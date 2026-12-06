from datetime import date, datetime
from django.core.management.base import BaseCommand, CommandError
from django.utils import timezone
from hubModels.models import ScheduledJobLog
from hubModels.recurring import process_due_recurring_transactions


class Command(BaseCommand):
    help = 'Processes and generates due recurring transactions up to a target date (default: today).'

    def add_arguments(self, parser):
        parser.add_argument(
            '--as-of',
            type=str,
            dest='as_of',
            default=None,
            help='Target reference date in YYYY-MM-DD format (default: today).',
        )

    def handle(self, *args, **options):
        as_of_str = options.get('as_of')
        as_of_date = None

        if as_of_str:
            try:
                as_of_date = datetime.strptime(as_of_str, '%Y-%m-%d').date()
            except ValueError:
                raise CommandError('Invalid date format for --as-of. Expected YYYY-MM-DD.')

        target_date = as_of_date or timezone.localdate()
        self.stdout.write(f"Processing recurring transactions up to {target_date}...")
        started_at = timezone.now()

        try:
            result = process_due_recurring_transactions(as_of_date=target_date)
            finished_at = timezone.now()
            generated = result['generated_count']
            deactivated = result['deactivated_count']

            ScheduledJobLog.record_job(
                job_name='process_recurring_transactions',
                status='SUCCESS',
                started_at=started_at,
                finished_at=finished_at,
                items_processed=generated,
                details={'target_date': str(target_date), 'deactivated_schedules': deactivated},
            )

            self.stdout.write(
                self.style.SUCCESS(
                    f"Successfully generated {generated} transaction(s). Deactivated {deactivated} expired schedule(s)."
                )
            )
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
