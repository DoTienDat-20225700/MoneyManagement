"""
Cash Flow Forecasting & Insolvency Risk Detection Engine (F03).

This service implements a deterministic cash flow simulation algorithm:
1. Daily variable burn rate estimation using Winsorized Exponentially Weighted Moving Average (EWMA).
2. Dynamic balance timeline simulation over horizons of 30, 60, or 90 days.
3. Liquidity risk detection (SAFE, WARNING, CRITICAL) and maximum shortfall quantification.
4. Structured advisory recommendations for proactive cash management.

Architecture:
- simulate_cashflow: Pure deterministic function decoupled from database/ORM for testing and backtesting.
- CashFlowForecastService: Service class integrating with forecasting_inputs.py with O(1) database queries.
"""

from dataclasses import dataclass
from datetime import date, datetime, timedelta
from decimal import Decimal, ROUND_CEILING, ROUND_HALF_UP
import math
import statistics
from typing import Any, Dict, List, Optional, Tuple, Union

from hubModels.models import Wallet
from hubModels.services.forecasting_inputs import FixedEvent, get_forecast_inputs


@dataclass(frozen=True)
class ForecastResult:
    """
    Immutable outcome of a cash flow forecasting simulation.
    """
    horizon_days: int
    current_balance: Decimal
    projected_end_balance: Decimal
    lowest_balance: Decimal
    lowest_balance_date: date
    first_warning_date: Optional[date]
    first_negative_date: Optional[date]
    max_shortfall: Decimal
    risk_level: str
    is_insolvency_risk: bool
    daily_burn_rate: Decimal
    low_confidence: bool
    history_days_used: int
    daily_timeline: List[Dict[str, Any]]
    recommendations: List[Dict[str, Any]]
    selected_alpha: Optional[Decimal] = None
    selected_estimator: Optional[str] = None
    alpha_fallback: bool = False

    def __getitem__(self, item: str) -> Any:
        return getattr(self, item)

    def to_dict(self) -> Dict[str, Any]:
        """
        Converts the forecast result into an API-ready serializable dictionary
        with currency values formatted to 2 decimal places and ISO dates.
        """
        result = {
            'horizon_days': self.horizon_days,
            'current_balance': f"{self.current_balance:.2f}",
            'projected_end_balance': f"{self.projected_end_balance:.2f}",
            'lowest_balance': f"{self.lowest_balance:.2f}",
            'lowest_balance_date': self.lowest_balance_date.isoformat(),
            'first_warning_date': self.first_warning_date.isoformat() if self.first_warning_date else None,
            'first_negative_date': self.first_negative_date.isoformat() if self.first_negative_date else None,
            'max_shortfall': f"{self.max_shortfall:.2f}",
            'risk_level': self.risk_level,
            'is_insolvency_risk': self.is_insolvency_risk,
            'daily_burn_rate': f"{self.daily_burn_rate:.2f}",
            'low_confidence': self.low_confidence,
            'history_days_used': self.history_days_used,
            'daily_timeline': [
                {
                    'date': pt['date'].isoformat() if isinstance(pt['date'], (date, datetime)) else str(pt['date']),
                    'balance': f"{Decimal(str(pt['balance'])):.2f}",
                    'lower_80': f"{Decimal(str(pt['lower_80'])):.2f}" if 'lower_80' in pt and pt['lower_80'] is not None else f"{Decimal(str(pt['balance'])):.2f}",
                    'upper_80': f"{Decimal(str(pt['upper_80'])):.2f}" if 'upper_80' in pt and pt['upper_80'] is not None else f"{Decimal(str(pt['balance'])):.2f}",
                    'lower_95': f"{Decimal(str(pt['lower_95'])):.2f}" if 'lower_95' in pt and pt['lower_95'] is not None else f"{Decimal(str(pt['balance'])):.2f}",
                    'upper_95': f"{Decimal(str(pt['upper_95'])):.2f}" if 'upper_95' in pt and pt['upper_95'] is not None else f"{Decimal(str(pt['balance'])):.2f}",
                    'fixed_events': [
                        {
                            'title': fe['title'],
                            'amount': f"{Decimal(str(fe['amount'])):.2f}",
                            'source': fe['source'],
                        }
                        for fe in pt.get('fixed_events', [])
                    ],
                }
                for pt in self.daily_timeline
            ],
            'recommendations': self.recommendations,
        }
        if self.selected_estimator is not None:
            result.update(selected_alpha=str(self.selected_alpha) if self.selected_alpha is not None else None,
                          selected_estimator=self.selected_estimator, alpha_fallback=self.alpha_fallback)
        return result


ADAPTIVE_ALPHA_GRID = tuple(Decimal(value) for value in ('0.02', '0.05', '0.1', '0.2', '0.3', '0.4', '0.5', '0.6'))
ADAPTIVE_MIN_HISTORY_DAYS = 30
ADAPTIVE_WARMUP_DAYS = 21


@dataclass(frozen=True)
class AlphaSelection:
    alpha: Optional[Decimal]
    estimator: str
    fallback: bool
    validation_mae: Optional[Decimal] = None


def _adaptive_history(daily_history, today):
    dated = {}
    for i, item in enumerate(daily_history):
        if isinstance(item, tuple):
            day, amount = item
        else:
            day, amount = today - timedelta(days=len(daily_history) - 1 - i), item
        if day > today:
            continue
        value = Decimal(str(amount))
        if not value.is_finite() or value < 0:
            raise ValueError('Adaptive spending must be finite and non-negative.')
        dated[day] = dated.get(day, Decimal('0')) + value
    if not dated:
        return []
    first, last = min(dated), max(dated)
    return [(first + timedelta(days=i), dated.get(first + timedelta(days=i), Decimal('0')))
            for i in range((last - first).days + 1)]


def _winsorized_values(values):
    n = len(values)
    mean = sum(values) / Decimal(n)
    variance = sum((x - mean) ** 2 for x in values) / Decimal(n)
    threshold = mean + Decimal('3') * Decimal(str(math.sqrt(float(variance))))
    return [min(x, threshold) for x in values]


def _estimate_variance_factor(n, alpha, estimator):
    """Var(burn-rate estimate) / Var(daily spend) for n independent days: sum of squared weights."""
    k = n if estimator == 'mean' else min(7, n)
    a = float(alpha)
    decay = (1 - a) ** (2 * (n - k))
    return decay / k + a / (2 - a) * (1 - decay)


def select_alpha(daily_history, today, alpha_grid=ADAPTIVE_ALPHA_GRID,
                 min_history_days=ADAPTIVE_MIN_HISTORY_DAYS) -> AlphaSelection:
    """Past-only expanding walk-forward one-step MAE, with fold-local winsorization.

    Mean is always a candidate alongside the numeric grid. Validation starts after
    21 warm-up days; targets remain raw spending (never winsorized). Minimum
    history gates selection, not the warm-up. Ties prefer the candidate nearest
    0.2; mean has alpha=None and tie distance 0.2. Numeric ties then use lower alpha.
    """
    if min_history_days < ADAPTIVE_WARMUP_DAYS + 1:
        raise ValueError('min_history_days must exceed the 21-day warm-up.')
    candidates = {None}
    for value in alpha_grid:
        if value == 'mean':
            continue
        candidate = Decimal(str(value))
        if not candidate.is_finite() or not 0 < candidate <= 1:
            raise ValueError('Alpha must be in (0, 1].')
        candidates.add(candidate)
    history = _adaptive_history(daily_history, today)
    if len(history) < min_history_days:
        return AlphaSelection(Decimal('0.2'), 'ewma', True)
    values = [value for _, value in history]
    losses = {candidate: Decimal('0') for candidate in candidates}
    for stop in range(ADAPTIVE_WARMUP_DAYS, len(values)):
        prefix = _winsorized_values(values[:stop])
        initial = sum(prefix[:7]) / Decimal(7)
        for candidate in candidates:
            prediction = sum(prefix) / Decimal(stop) if candidate is None else initial
            if candidate is not None:
                for value in prefix[7:]:
                    prediction = candidate * value + (Decimal('1') - candidate) * prediction
            prediction = prediction.quantize(Decimal('0.01'), rounding=ROUND_HALF_UP)
            losses[candidate] += abs(prediction - values[stop])
    chosen = min(candidates, key=lambda candidate: (
        losses[candidate], abs((candidate or Decimal('0')) - Decimal('0.2')),
        candidate or Decimal('0'),
    ))
    return AlphaSelection(chosen, 'mean' if chosen is None else 'ewma', False,
                          losses[chosen] / Decimal(len(values) - ADAPTIVE_WARMUP_DAYS))


def calculate_daily_burn_rate(
    daily_history: List[Union[Tuple[date, Decimal], Decimal, float, int]],
    today: date,
    alpha: Decimal = Decimal('0.2'),
    estimator: str = "ewma",
    winsorize: bool = True,
) -> Tuple[Decimal, bool, int]:
    """
    Estimates daily variable spending burn rate (D_variable) using Winsorized EWMA or Simple Mean.

    Parameters:
    - estimator: "ewma" (default), "mean", or "ewma_adaptive" (past-only mean/alpha selection).
    - winsorize: True (default) caps extreme outliers at mu + 3 * sigma; False keeps original values.
    - alpha: EWMA smoothing factor (default 0.2).

    Outlier Winsorization Rule:
    When winsorize=True, observations exceeding mu + 3 * sigma are capped (winsorized).
    No days are dropped to maintain the full historical continuum.

    Estimation Rule:
    - If estimator == "ewma":
        EWMA_t = alpha * X_t + (1 - alpha) * EWMA_(t-1), initialized using average of the first 7 days.
    - If estimator == "mean":
        Simple arithmetic mean across the entire (winsorized or raw) history.

    Confidence Rule:
    low_confidence is True if the number of historical days from the first non-zero spending
    up to today is less than 14. If there is no spending history, D_variable = 0 and low_confidence = True.

    Returns:
        (D_variable, low_confidence, history_days_used)
    """
    if estimator == 'ewma_adaptive':
        daily_history = _adaptive_history(daily_history, today)
        selection = select_alpha(daily_history, today)
        alpha = selection.alpha or Decimal('0.2')
        estimator = selection.estimator
    if not daily_history:
        return Decimal('0.00'), True, 0

    # Extract date and value
    parsed_items: List[Tuple[Optional[date], Decimal]] = []
    for item in daily_history:
        if isinstance(item, tuple) and len(item) == 2:
            d_val = item[0] if isinstance(item[0], date) else None
            parsed_items.append((d_val, Decimal(str(item[1]))))
        else:
            parsed_items.append((None, Decimal(str(item))))

    values = [val for _, val in parsed_items]
    n = len(values)

    # Detect first actual spending date
    first_spending_idx: Optional[int] = None
    for idx, val in enumerate(values):
        if val > Decimal('0.00'):
            first_spending_idx = idx
            break

    if first_spending_idx is None:
        # No recorded spending in history
        return Decimal('0.00'), True, 0

    first_item = parsed_items[first_spending_idx]
    if first_item[0] is not None:
        history_days_used = max(1, (today - first_item[0]).days + 1)
    else:
        history_days_used = n - first_spending_idx

    low_confidence = history_days_used < 14

    active_values = values[first_spending_idx:]
    active_n = len(active_values)

    # Outlier handling: Winsorization or Raw values
    if winsorize:
        processed_values = _winsorized_values(active_values)
    else:
        processed_values = list(active_values)

    # Estimator selection
    if estimator == "mean":
        d_val = sum(processed_values) / Decimal(active_n)
    elif estimator == "ewma":
        k = min(7, active_n)
        init_avg = sum(processed_values[:k]) / Decimal(k)
        ewma = init_avg
        for x in processed_values[k:]:
            ewma = alpha * x + (Decimal('1') - alpha) * ewma
        d_val = ewma
    else:
        raise ValueError(f"Unknown estimator: {estimator}. Supported options are 'ewma', 'mean', and 'ewma_adaptive'.")

    d_variable = d_val.quantize(Decimal('0.01'), rounding=ROUND_HALF_UP)
    return d_variable, low_confidence, history_days_used


def simulate_cashflow(
    current_balance: Decimal,
    events: List[Union[FixedEvent, Dict[str, Any]]],
    daily_history: List[Union[Tuple[date, Decimal], Decimal, float, int]],
    today: date,
    days: int,
    safety_buffer: Decimal = Decimal('0.00'),
    alpha: Decimal = Decimal('0.2'),
    estimator: str = "ewma",
    winsorize: bool = True,
) -> ForecastResult:
    """
    Pure simulation function that projects daily cash balances without any database calls.

    Timeline Rules:
    - Timeline spans days + 1 points, from t=0 (today) to t=days (today + days).
    - t=0: balance = current_balance + sum(fixed events on today).
      Variable spending is NOT deducted on t=0 because current_balance already incorporates today's spending.
    - t>=1: W(t) = W(t-1) + sum(fixed events on date t) - D_variable.

    Risk Detection Rules:
    - lowest_balance and lowest_balance_date (first date where balance reaches lowest level).
    - first_warning_date: first date where balance < safety_buffer.
    - first_negative_date: first date where balance < 0.
    - risk_level:
        CRITICAL if any balance < 0
        WARNING if balance < safety_buffer (and not negative, safety_buffer > 0)
        SAFE otherwise
    - is_insolvency_risk = (risk_level == 'CRITICAL')
    - max_shortfall = maximum shortfall amount (abs of lowest balance if negative, else 0).

    Recommendations:
    - SHORTFALL_RISK: identifies largest fixed outflow on or immediately before insolvency date.
    - REDUCE_DAILY_SPENDING: calculates required daily spending cut to avert insolvency.
    - BELOW_BUFFER: warns about dip below safety buffer.
    - LOW_CONFIDENCE: advises when historical data is under 14 days.
    - ALL_CLEAR: emitted when risk level is SAFE.
    """
    if not isinstance(current_balance, Decimal):
        current_balance = Decimal(str(current_balance))
    if not isinstance(safety_buffer, Decimal):
        safety_buffer = Decimal(str(safety_buffer))

    selection = None
    if estimator == 'ewma_adaptive':
        daily_history = _adaptive_history(daily_history, today)
        selection = select_alpha(daily_history, today)
        estimator = selection.estimator
        alpha = selection.alpha or Decimal('0.2')

    d_variable, low_confidence, history_days_used = calculate_daily_burn_rate(
        daily_history=daily_history,
        today=today,
        alpha=alpha,
        estimator=estimator,
        winsorize=winsorize,
    )

    # Standardize events into (date, amount, title, source)
    normalized_events: List[Dict[str, Any]] = []
    for ev in events:
        if isinstance(ev, dict):
            ev_date = ev['date'] if isinstance(ev['date'], date) else date.fromisoformat(str(ev['date']))
            ev_amt = Decimal(str(ev['amount']))
            ev_title = str(ev.get('title', ''))
            ev_source = str(ev.get('source', ''))
        else:
            ev_date = ev.date
            ev_amt = Decimal(str(ev.amount))
            ev_title = ev.title
            ev_source = ev.source
        normalized_events.append({
            'date': ev_date,
            'amount': ev_amt,
            'title': ev_title,
            'source': ev_source,
        })

    # Group fixed events by date
    events_by_date: Dict[date, List[Dict[str, Any]]] = {}
    for ev in normalized_events:
        events_by_date.setdefault(ev['date'], []).append(ev)

    # Build timeline: days + 1 points (t = 0 to days)
    daily_timeline: List[Dict[str, Any]] = []
    prev_balance = current_balance

    lowest_balance: Optional[Decimal] = None
    lowest_balance_date: date = today
    first_negative_date: Optional[date] = None
    first_warning_date: Optional[date] = None

    # Forecast error after t days = t future daily deviations + t * (error of the burn-rate estimate).
    # Future days are raw spending; the estimate uses winsorized history, so each has its own variance.
    hist_amounts = []
    for item in daily_history:
        val = item[1] if isinstance(item, tuple) and len(item) == 2 else item
        try:
            val_dec = Decimal(str(val))
            if val_dec >= Decimal('0.00'):
                hist_amounts.append(val_dec)
        except Exception:
            pass

    first_active_idx = next((i for i, v in enumerate(hist_amounts) if v > Decimal('0.00')), None)
    active_hist = hist_amounts[first_active_idx:] if first_active_idx is not None else []
    var_daily = var_estimate = 0.0
    if len(active_hist) >= 2:
        fitted = _winsorized_values(active_hist) if winsorize else active_hist
        var_daily = float(statistics.variance(active_hist))
        var_estimate = float(statistics.variance(fitted)) * _estimate_variance_factor(len(fitted), alpha, estimator)

    for t in range(days + 1):
        cur_date = today + timedelta(days=t)
        cur_events = events_by_date.get(cur_date, [])
        fixed_sum = sum((e['amount'] for e in cur_events), Decimal('0.00'))

        if t == 0:
            balance = current_balance + fixed_sum
        else:
            balance = prev_balance + fixed_sum - d_variable

        prev_balance = balance

        # Prediction intervals (80% z=1.28155, 95% z=1.95996)
        if t == 0 or var_daily == 0:
            lower_80 = balance
            upper_80 = balance
            lower_95 = balance
            upper_95 = balance
        else:
            spread_t = math.sqrt(t * var_daily + t * t * var_estimate)
            margin_80 = Decimal(str(round(1.28155 * spread_t, 2)))
            margin_95 = Decimal(str(round(1.95996 * spread_t, 2)))
            lower_80 = balance - margin_80
            upper_80 = balance + margin_80
            lower_95 = balance - margin_95
            upper_95 = balance + margin_95

        # Track lowest balance and dates
        if lowest_balance is None or balance < lowest_balance:
            lowest_balance = balance
            lowest_balance_date = cur_date

        if balance < Decimal('0.00') and first_negative_date is None:
            first_negative_date = cur_date

        if balance < safety_buffer and first_warning_date is None:
            first_warning_date = cur_date

        daily_timeline.append({
            'date': cur_date,
            'balance': balance,
            'lower_80': lower_80,
            'upper_80': upper_80,
            'lower_95': lower_95,
            'upper_95': upper_95,
            'fixed_events': [
                {
                    'title': e['title'],
                    'amount': e['amount'],
                    'source': e['source'],
                }
                for e in cur_events
            ],
        })

    assert lowest_balance is not None
    projected_end_balance = daily_timeline[-1]['balance']

    # Determine risk level & shortfall
    if lowest_balance < Decimal('0.00'):
        risk_level = 'CRITICAL'
        is_insolvency_risk = True
        max_shortfall = abs(lowest_balance)
    elif safety_buffer > Decimal('0.00') and first_warning_date is not None:
        risk_level = 'WARNING'
        is_insolvency_risk = False
        max_shortfall = Decimal('0.00')
    else:
        risk_level = 'SAFE'
        is_insolvency_risk = False
        max_shortfall = Decimal('0.00')

    # Generate structured recommendations
    recommendations: List[Dict[str, Any]] = []

    if low_confidence:
        recommendations.append({
            'code': 'LOW_CONFIDENCE',
            'params': {},
        })

    if risk_level == 'CRITICAL':
        assert first_negative_date is not None
        # Identify the largest fixed expense on or before first_negative_date
        relevant_fixed_expenses = [
            e for e in normalized_events
            if e['date'] <= first_negative_date and e['amount'] < Decimal('0.00')
        ]
        if relevant_fixed_expenses:
            largest_expense_event = min(relevant_fixed_expenses, key=lambda e: e['amount'])
            event_title = largest_expense_event['title']
        else:
            event_title = "Chi tiêu sinh hoạt định kỳ"

        recommendations.append({
            'code': 'SHORTFALL_RISK',
            'params': {
                'date': first_negative_date.isoformat(),
                'shortfall': f"{max_shortfall:.2f}",
                'event_title': event_title,
            },
        })

        days_until = (first_negative_date - today).days
        if days_until > 0:
            daily_cut = (max_shortfall / Decimal(days_until)).quantize(Decimal('1'), rounding=ROUND_CEILING)
            recommendations.append({
                'code': 'REDUCE_DAILY_SPENDING',
                'params': {
                    'days_until': days_until,
                    'daily_cut': f"{daily_cut:.2f}",
                },
            })

    elif risk_level == 'WARNING':
        assert first_warning_date is not None
        recommendations.append({
            'code': 'BELOW_BUFFER',
            'params': {
                'date': first_warning_date.isoformat(),
                'buffer': f"{safety_buffer:.2f}",
            },
        })

    else:
        recommendations.append({
            'code': 'ALL_CLEAR',
            'params': {},
        })

    return ForecastResult(
        horizon_days=days,
        current_balance=current_balance,
        projected_end_balance=projected_end_balance,
        lowest_balance=lowest_balance,
        lowest_balance_date=lowest_balance_date,
        first_warning_date=first_warning_date,
        first_negative_date=first_negative_date,
        max_shortfall=max_shortfall,
        risk_level=risk_level,
        is_insolvency_risk=is_insolvency_risk,
        daily_burn_rate=d_variable,
        low_confidence=low_confidence,
        history_days_used=history_days_used,
        daily_timeline=daily_timeline,
        recommendations=recommendations,
        selected_alpha=selection.alpha if selection else None,
        selected_estimator=selection.estimator if selection else None,
        alpha_fallback=selection.fallback if selection else False,
    )


class CashFlowForecastService:
    """
    Facade service integrating data-access inputs with the pure simulation algorithm.
    Guarantees O(1) fixed database queries.
    """

    @classmethod
    def forecast(
        cls,
        wallet: Wallet,
        days: int = 30,
        safety_buffer: Decimal = Decimal('0.00'),
    ) -> ForecastResult:
        """
        Executes a cash flow forecast for the given wallet.
        """
        inputs = get_forecast_inputs(wallet, days=days)
        return simulate_cashflow(
            current_balance=inputs.current_balance,
            events=inputs.events,
            daily_history=inputs.daily_variable_history,
            today=inputs.today,
            days=days,
            safety_buffer=safety_buffer,
        )
