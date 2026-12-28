import logging
from datetime import date, datetime, timedelta
from itertools import count
from typing import Iterator

from dateutil.relativedelta import relativedelta
from django.db import transaction as db_transaction
from django.utils import timezone
from .models import Transaction, TransactionRecurrency

logger = logging.getLogger(__name__)

MAX_NEW_PER_RUN = 1000


def calculate_next_occurrence(base_date: date, amount: int, duration: str, step: int) -> date:
    """Calculate the k-th recurrence date from a base date."""
    if duration == 'DAYS':
        return base_date + timedelta(days=step * amount)
    elif duration == 'WEEKS':
        return base_date + timedelta(weeks=step * amount)
    elif duration == 'MONTHS':
        return base_date + relativedelta(months=step * amount)
    elif duration == 'YEARS':
        return base_date + relativedelta(years=step * amount)
    raise ValueError(f"Unsupported recurrence duration: {duration}")


def occurrences_after(base_date: date, amount: int, duration: str, after: date = None) -> Iterator[date]:
    """Yield, in order, the occurrences of a schedule later than both its base date and `after`."""
    after = max(after or base_date, base_date)
    elapsed = {
        'DAYS': (after - base_date).days,
        'WEEKS': (after - base_date).days // 7,
        'MONTHS': (after.year - base_date.year) * 12 + after.month - base_date.month,
        'YEARS': after.year - base_date.year,
    }
    if duration not in elapsed:
        raise ValueError(f"Unsupported recurrence duration: {duration}")
    # Every step before this one falls on or before `after`.
    for step in count(max(1, elapsed[duration] // amount)):
        try:
            occ_date = calculate_next_occurrence(base_date, amount, duration, step)
        except (OverflowError, ValueError):
            return  # Past the last date the calendar supports.
        if occ_date > after:
            yield occ_date


def _process_schedule(rec_pk: int, as_of_date: date) -> tuple[list[Transaction], bool, bool]:
    """Generate one schedule's due occurrences. Returns (new transactions, deactivated, failed)."""
    # The optional label join may be NULL. Lock only the schedule row.
    rec = TransactionRecurrency.objects.select_for_update(of=('self',), skip_locked=True).select_related(
        'transaction', 'transaction__wallet', 'transaction__label'
    ).filter(pk=rec_pk, active=True, transaction__recurrent=True).first()
    if not rec:
        return [], False, False
    base_tx = rec.transaction
    if not base_tx:
        return [], False, False

    if not rec.amount or rec.amount <= 0:
        logger.warning(f"Transaction {base_tx.pk} has invalid recurrence amount: {rec.amount}")
        return [], False, False

    valid_durations = {choice[0] for choice in TransactionRecurrency.DURATION_TYPES}
    if rec.duration not in valid_durations:
        logger.warning(f"Transaction {base_tx.pk} has invalid recurrence duration: {rec.duration}")
        return [], False, False

    base_date = base_tx.date
    end_date_limit = None
    if rec.end_date:
        end_date_limit = rec.end_date.date() if isinstance(rec.end_date, datetime) else rec.end_date

    # Check if the schedule has already expired before the base date or today
    if end_date_limit and end_date_limit < as_of_date and end_date_limit < base_date:
        rec.active = False
        rec.save(update_fields=['active'])
        return [], True, False

    new_transactions = []
    failed = False
    for occ_date in occurrences_after(base_date, rec.amount, rec.duration, rec.generated_until):
        # Do not generate occurrences past as_of_date (never generate future occurrences)
        if occ_date > as_of_date:
            break

        # If an end date is configured and this occurrence is past end_date, deactivate and stop
        if end_date_limit and occ_date > end_date_limit:
            rec.active = False
            break

        if len(new_transactions) >= MAX_NEW_PER_RUN:
            logger.warning(f"Recurring transaction {base_tx.pk} is far behind; the next run continues it.")
            break

        # An occurrence may already exist after the marker, e.g. from a run with a later --as-of.
        if not Transaction.objects.filter(base_transaction=base_tx, date=occ_date).exists():
            new_tx = Transaction(
                base_transaction=base_tx,
                wallet=base_tx.wallet,
                title=base_tx.title,
                value=base_tx.value,
                type=base_tx.type,
                label=base_tx.label,
                date=occ_date,
                update_wallet=base_tx.update_wallet,
                recurrent=False,
                imported=False,
            )
            try:
                # The savepoint undoes only this occurrence; earlier ones stay.
                with db_transaction.atomic():
                    new_tx.save(is_first_save=True)
            except Exception:
                logger.exception(f"Recurring transaction {base_tx.pk} failed on {occ_date}.")
                failed = True
                break
            new_transactions.append(new_tx)
        rec.generated_until = occ_date

    rec.save(update_fields=['active', 'generated_until'])
    return new_transactions, not rec.active, failed


def process_due_recurring_transactions(as_of_date: date = None) -> dict:
    """
    Scans all active recurrent transactions and generates occurrences due up to `as_of_date`.
    Ensures idempotency with each schedule's `generated_until` marker, so occurrences the user
    deleted stay deleted, and with the unique (base_transaction, date) constraint.
    A schedule that fails stops at the failing occurrence and is retried on the next run;
    the other schedules still run.
    Deactivates schedules that have passed their `end_date`.
    """
    if as_of_date is None:
        as_of_date = timezone.localdate()
    elif isinstance(as_of_date, datetime):
        as_of_date = as_of_date.date()

    active_recurrencies = list(TransactionRecurrency.objects.filter(
        active=True,
        transaction__recurrent=True,
    ).values_list('pk', flat=True))

    deactivated_count = 0
    failed_count = 0
    generated_transactions = []

    for rec_pk in active_recurrencies:
        try:
            with db_transaction.atomic():
                new_transactions, deactivated, failed = _process_schedule(rec_pk, as_of_date)
        except Exception:
            logger.exception(f"Recurring schedule {rec_pk} failed.")
            failed_count += 1
            continue
        generated_transactions.extend(new_transactions)
        deactivated_count += deactivated
        failed_count += failed

    return {
        'generated_count': len(generated_transactions),
        'deactivated_count': deactivated_count,
        'failed_count': failed_count,
        'generated_transactions': generated_transactions,
    }
