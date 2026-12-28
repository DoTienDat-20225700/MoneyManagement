import datetime
from decimal import Decimal
from io import StringIO
from itertools import islice
from unittest.mock import patch

from django.core.exceptions import ValidationError
from django.core.management import call_command
from django.core.management.base import CommandError
from django.test import TestCase
from django.utils import timezone
from rest_framework.test import APIClient

from hubModels.factory import TransactionFactory
from hubModels.models import (
    CreditCardDetails, ScheduledJobLog, Transaction, TransactionRecurrency, Wallet,
)
from hubModels.recurring import occurrences_after, process_due_recurring_transactions
from hubModels.services.forecasting_inputs import get_recurring_events

D = datetime.date


class RecurringReliabilityTests(TestCase):
    def setUp(self):
        self.factory = TransactionFactory()
        self.user = self.factory.create_user()
        self.wallet = self.user.get_wallet()
        self.wallet.set_balance(1000000)

    def schedule(self, date, amount=1, duration='MONTHS', wallet=None, value=10, **options):
        tx = Transaction.objects.create(
            wallet=wallet or self.wallet, title='Rent', value=Decimal(value), type='EXPENSE',
            date=date, update_wallet=True, recurrent=True)
        tx.recurrency = TransactionRecurrency.objects.create(
            transaction=tx, amount=amount, duration=duration, **options)
        tx.save(update_fields=['recurrency'])
        return tx

    def dates(self, tx):
        return list(Transaction.objects.filter(base_transaction=tx).order_by('date').values_list('date', flat=True))

    def card(self, available):
        wallet = Wallet.objects.create(
            user=self.user, name='Card', wallet_type='CREDIT', current_amount=available)
        CreditCardDetails.objects.create(wallet=wallet, credit_limit=1000)
        return wallet

    # --- one bad schedule must not stop the others -------------------------

    def test_failing_schedule_keeps_its_earlier_occurrences_and_does_not_block_others(self):
        card = self.card(available=150)
        broken = self.schedule(D(2026, 1, 5), wallet=card, value=100)
        healthy = self.schedule(D(2026, 1, 5))

        result = process_due_recurring_transactions(D(2026, 4, 10))

        self.assertEqual(self.dates(broken), [D(2026, 2, 5)])
        self.assertEqual(self.dates(healthy), [D(2026, 2, 5), D(2026, 3, 5), D(2026, 4, 5)])
        self.assertEqual((result['generated_count'], result['failed_count']), (4, 1))
        card.refresh_from_db()
        self.assertEqual(card.current_amount, 50)

        # Once the card has room again, only the missing occurrences are charged.
        card.set_balance(1000)
        result = process_due_recurring_transactions(D(2026, 4, 10))
        self.assertEqual((result['generated_count'], result['failed_count']), (2, 0))
        self.assertEqual(self.dates(broken), [D(2026, 2, 5), D(2026, 3, 5), D(2026, 4, 5)])

    def test_unexpected_error_in_one_schedule_does_not_stop_the_job(self):
        self.schedule(D(2026, 1, 5), duration='WEEKS')
        healthy = self.schedule(D(2026, 1, 5))

        def explode_on_weeks(base_date, amount, duration, after=None):
            if duration == 'WEEKS':
                raise RuntimeError('unexpected')
            return occurrences_after(base_date, amount, duration, after)

        with patch('hubModels.recurring.occurrences_after', side_effect=explode_on_weeks):
            result = process_due_recurring_transactions(D(2026, 2, 10))
        self.assertEqual((result['generated_count'], result['failed_count']), (1, 1))
        self.assertEqual(self.dates(healthy), [D(2026, 2, 5)])

    def test_command_reports_partial_failure(self):
        self.schedule(D(2026, 1, 5), wallet=self.card(available=0), value=100)
        self.schedule(D(2026, 1, 5))
        output = StringIO()
        with self.assertRaises(CommandError):
            call_command('process_recurring_transactions', '--as-of', '2026-02-10', stdout=output)
        self.assertIn('1 schedule(s) failed', output.getvalue())
        log = ScheduledJobLog.objects.get()
        self.assertEqual((log.status, log.items_processed), ('FAILED', 1))
        self.assertEqual(log.details['failed_schedules'], 1)

    def test_out_of_range_interval_breaks_neither_the_job_nor_the_forecast(self):
        for duration in ('DAYS', 'WEEKS', 'MONTHS', 'YEARS'):
            self.schedule(D(2026, 1, 5), amount=10**9, duration=duration)
        healthy = self.schedule(D(2026, 1, 5))
        self.assertEqual(process_due_recurring_transactions(D(2026, 2, 10))['failed_count'], 0)
        self.assertEqual(self.dates(healthy), [D(2026, 2, 5)])
        client = APIClient()
        client.force_authenticate(self.user)
        self.assertEqual(client.get('/api/forecast/cashflow/').status_code, 200)

    def test_interval_must_be_between_1_and_1000(self):
        data = {'title': 'Rent', 'value': 10, 'date': '2026-01-05', 'type': 'EXPENSE',
                'recurrent': True, 'duration': 'DAYS'}
        for amount in (0, 1001, 10**9):
            with self.subTest(amount=amount), self.assertRaises(ValidationError):
                Transaction.create_from_json({**data, 'amount': amount}, self.user.pk)
        tx = Transaction.create_from_json({**data, 'amount': 1000}, self.user.pk)
        with self.assertRaises(ValidationError):
            Transaction.update_from_json(tx.pk, self.user, {'amount': 1001})

    # --- deleted occurrences and edited schedules ---------------------------

    def test_deleted_occurrence_does_not_come_back(self):
        tx = self.schedule(D(2026, 1, 5))
        process_due_recurring_transactions(D(2026, 4, 10))
        for date in (D(2026, 3, 5), D(2026, 4, 5)):
            Transaction.objects.get(base_transaction=tx, date=date).delete()
        self.wallet.refresh_from_db()
        balance = self.wallet.current_amount

        self.assertEqual(process_due_recurring_transactions(D(2026, 4, 10))['generated_count'], 0)
        self.wallet.refresh_from_db()
        self.assertEqual(self.wallet.current_amount, balance)
        events = get_recurring_events(self.wallet, D(2026, 4, 10), D(2026, 5, 10), D(2026, 4, 10))
        self.assertEqual([event.date for event in events], [D(2026, 5, 5)])

    def test_moving_the_day_does_not_bill_the_same_month_twice(self):
        tx = self.schedule(D(2026, 1, 5))
        process_due_recurring_transactions(D(2026, 4, 10))
        for day in ('2026-01-06', '2026-01-07', '2026-01-06'):
            Transaction.update_from_json(tx.pk, self.user, {'date': day})
        process_due_recurring_transactions(D(2026, 5, 10))
        self.assertEqual(self.dates(tx), [D(2026, 2, 5), D(2026, 3, 5), D(2026, 4, 5), D(2026, 5, 6)])

    def test_edit_that_keeps_the_schedule_does_not_move_the_marker(self):
        tx = self.schedule(D(2026, 1, 5))
        process_due_recurring_transactions(D(2026, 4, 10))
        Transaction.update_from_json(tx.pk, self.user, {
            'title': 'New rent', 'date': '2026-01-05', 'recurrent': True, 'amount': 1, 'duration': 'MONTHS'})
        self.assertEqual(TransactionRecurrency.objects.get(transaction=tx).generated_until, D(2026, 4, 5))

    def test_switching_through_years_does_not_silence_the_schedule_until_next_year(self):
        today = timezone.localdate()
        tx = self.schedule(today - datetime.timedelta(days=3), duration='DAYS')
        process_due_recurring_transactions(today)
        for duration in ('YEARS', 'DAYS'):
            Transaction.update_from_json(tx.pk, self.user, {'amount': 1, 'duration': duration})
        self.assertEqual(TransactionRecurrency.objects.get(transaction=tx).generated_until, today)
        tomorrow = today + datetime.timedelta(days=1)
        self.assertEqual(process_due_recurring_transactions(tomorrow)['generated_count'], 1)

    # --- long schedules ------------------------------------------------------

    def test_schedule_continues_past_1000_occurrences(self):
        today = D(2026, 4, 10)
        tx = self.schedule(today - datetime.timedelta(days=1005), duration='DAYS',
                           generated_until=today - datetime.timedelta(days=2))
        self.assertEqual(process_due_recurring_transactions(today)['generated_count'], 2)
        self.assertEqual(self.dates(tx), [today - datetime.timedelta(days=1), today])
        events = get_recurring_events(self.wallet, today, today + datetime.timedelta(days=3), today)
        self.assertEqual(len(events), 3)

    def test_one_run_generates_a_bounded_batch_and_the_next_run_resumes(self):
        tx = self.schedule(D(2026, 1, 1), duration='DAYS')
        with patch('hubModels.recurring.MAX_NEW_PER_RUN', 3):
            self.assertEqual(process_due_recurring_transactions(D(2026, 1, 6))['generated_count'], 3)
            self.assertEqual(process_due_recurring_transactions(D(2026, 1, 6))['generated_count'], 2)
        self.assertEqual(self.dates(tx), [D(2026, 1, day) for day in range(2, 7)])

    def test_jump_matches_counting_from_the_first_step(self):
        for base in (D(2024, 1, 31), D(2024, 2, 29), D(2025, 12, 31)):
            for duration in ('DAYS', 'WEEKS', 'MONTHS', 'YEARS'):
                for amount in (1, 2, 5, 13):
                    every = list(islice(occurrences_after(base, amount, duration), 60))
                    for offset in (-10, 0, 1, 27, 28, 29, 30, 31, 59, 365, 366, 400):
                        after = base + datetime.timedelta(days=offset)
                        expected = next(date for date in every if date > after) if every[-1] > after else None
                        if expected:
                            with self.subTest(base=base, duration=duration, amount=amount, after=after):
                                self.assertEqual(next(occurrences_after(base, amount, duration, after)), expected)
        with self.assertRaises(ValueError):
            next(occurrences_after(D(2026, 1, 1), 1, 'HOURS'))

    # --- backups ---------------------------------------------------------------

    def restore(self, remove_marker):
        tx = self.schedule(D(2026, 1, 5))
        process_due_recurring_transactions(D(2026, 4, 10))
        client = APIClient()
        client.force_authenticate(self.user)
        self.user.set_password('Review@2026!')
        self.user.save()
        backup = client.get('/api/account/backup/').json()
        for record in backup['records']:
            if record['model'] == 'hubmodels.transactionrecurrency':
                self.assertEqual(record['fields']['generated_until'], '2026-04-05')
                record['fields']['amount'] = 5000  # Old rows above the new limit stay restorable.
                if remove_marker:
                    del record['fields']['generated_until']
        response = client.post('/api/account/backup/', {'password': 'Review@2026!', 'backup': backup}, format='json')
        self.assertEqual(response.status_code, 201, response.data)
        return TransactionRecurrency.objects.exclude(transaction=tx).get()

    def test_backup_keeps_the_marker(self):
        self.assertEqual(self.restore(remove_marker=False).generated_until, D(2026, 4, 5))

    def test_backup_from_before_the_marker_gets_it_from_its_occurrences(self):
        self.assertEqual(self.restore(remove_marker=True).generated_until, D(2026, 4, 5))
