from datetime import datetime, date
from celery import shared_task
from django.utils import timezone

from hubModels.models import ScheduledJobLog
from hubModels.recurring import process_due_recurring_transactions


@shared_task(name='hubModels.tasks.process_recurring_transactions_task')
def process_recurring_transactions_task(as_of_str=None):
    """Celery background worker task to process recurring schedules."""
    target_date = datetime.strptime(as_of_str, '%Y-%m-%d').date() if as_of_str else timezone.localdate()
    started_at = timezone.now()
    try:
        result = process_due_recurring_transactions(as_of_date=target_date)
        finished_at = timezone.now()
        ScheduledJobLog.record_job(
            job_name='process_recurring_transactions',
            status='SUCCESS',
            started_at=started_at,
            finished_at=finished_at,
            items_processed=result['generated_count'],
            details={'target_date': str(target_date), 'deactivated_schedules': result['deactivated_count']},
        )
        return result
    except Exception as e:
        finished_at = timezone.now()
        ScheduledJobLog.record_job(
            job_name='process_recurring_transactions',
            status='FAILED',
            started_at=started_at,
            finished_at=finished_at,
            items_processed=0,
            error_message=str(e),
        )
        raise e
