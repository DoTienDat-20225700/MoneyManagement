"""Monthly periods are named after the month in which the period starts."""
from datetime import date, timedelta

from dateutil.relativedelta import relativedelta


def cycle_bounds(year, month, start_day=1):
    start = date(year, month, start_day)
    return start, start + relativedelta(months=1) - timedelta(days=1)


def cycle_month(on_date, start_day=1):
    start = on_date.replace(day=start_day)
    if on_date < start:
        start -= relativedelta(months=1)
    return start.year, start.month


def current_cycle(start_day=1, today=None):
    from django.utils import timezone
    year, month = cycle_month(today or timezone.localdate(), start_day)
    return cycle_bounds(year, month, start_day)
