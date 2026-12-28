import datetime
from decimal import Decimal
from unittest.mock import patch

from django.core.exceptions import ValidationError
from django.core.files.uploadedfile import SimpleUploadedFile
from django.db import IntegrityError, connection
from django.test import TestCase
from django.test.utils import CaptureQueriesContext
from rest_framework.test import APIClient

from hubModels.cycles import cycle_bounds
from hubModels.factory import TransactionFactory
from hubModels.importer import InvoiceProcessingException
from hubModels.models import (
    CategoryBudget, CustomLabel, DebtLoan, DebtPayment, SavingPlan, SavingPlanContribution,
    Transaction, TransactionRecurrency, Wallet,
)
from hubModels.recurring import process_due_recurring_transactions

D = datetime.date


class AuditFixTests(TestCase):
    def setUp(self):
        self.user = TransactionFactory().create_user()
        self.user.set_password('Review@2026!')
        self.user.save()
        self.wallet = self.user.get_wallet()
        self.wallet.set_balance(1000000)
        self.other_wallet = Wallet.objects.create(user=self.user, name='Other', current_amount=1000)
        self.label = CustomLabel.objects.create(wallet=self.wallet, name='Food', color='#112233')
        self.client = APIClient()
        self.client.force_authenticate(self.user)

    def transaction(self, **fields):
        return Transaction.objects.create(**{
            'wallet': self.wallet, 'title': 'Rent', 'value': 10, 'type': 'EXPENSE',
            'date': D(2026, 1, 5), 'label': self.label, 'update_wallet': True, **fields})

    def schedule(self):
        tx = self.transaction(recurrent=True)
        tx.recurrency = TransactionRecurrency.objects.create(transaction=tx, amount=1, duration='MONTHS')
        tx.save(update_fields=['recurrency'])
        return tx

    # --- transaction list --------------------------------------------------

    def test_chart_type_accepts_only_list_and_label_totals(self):
        self.transaction()
        url = '/api/transactions/?start_date=2026-01-01&end_date=2026-01-31&chart_type='
        self.assertEqual(self.client.get(f'{url}1').status_code, 400)
        response = self.client.get(f'{url}2')
        self.assertEqual(response.status_code, 200)
        self.assertEqual([(row['label_name'], row['value']) for row in response.json()], [('Food', 10)])

    # --- lists use the same number of queries for any number of rows -------

    def assert_constant_queries(self, url, add_row):
        def count():
            with CaptureQueriesContext(connection) as queries:
                response = self.client.get(url)
            self.assertEqual(response.status_code, 200)
            return len(queries), len(response.json())

        add_row()
        few, rows_before = count()
        for _ in range(5):
            add_row()
        many, rows_after = count()
        self.assertEqual(rows_after, rows_before + 5)
        self.assertEqual(many, few)

    def test_transaction_list_queries(self):
        self.assert_constant_queries('/api/transactions/', self.schedule)

    def add_debt(self):
        debt = DebtLoan.objects.create(
            wallet=self.wallet, person_name='An', type='INSTALLMENT', principal_amount=300,
            start_date=D(2026, 1, 5), installment_months=3)
        for day in (1, 2):
            DebtPayment.objects.create(debt=debt, amount=Decimal('50.25'), date=D(2026, 2, day))
        return debt

    def test_debt_list_queries_and_totals(self):
        self.assert_constant_queries('/api/debts/', self.add_debt)
        self.assert_constant_queries('/api/debts/?type=INSTALLMENT&status=OVERDUE', self.add_debt)
        debt = self.client.get('/api/debts/').json()[0]
        self.assertEqual((debt['total_paid'], debt['remaining_amount']), ('100.50', '199.50'))
        self.assertEqual(debt, self.client.get(f"/api/debts/{debt['id']}").json())

    def add_plan(self):
        plan = SavingPlan.objects.create(wallet=self.wallet, title='Trip', amount=1000)
        for day in (1, 2):
            SavingPlanContribution.objects.create(
                saving_plan=plan, user=self.user, amount=Decimal('50.25'), date=D(2026, 2, day))
        return plan

    def test_saving_plan_list_queries_and_totals(self):
        self.assert_constant_queries('/api/savingplans/', self.add_plan)
        self.assert_constant_queries('/api/savingplans/?status=active', self.add_plan)
        plan = self.client.get('/api/savingplans/').json()[0]
        self.assertEqual((Decimal(plan['amount_saved']), plan['contribution_count']), (Decimal('100.50'), 2))
        self.assertEqual(plan, self.client.get(f"/api/savingplans/{plan['id']}").json())

    # --- moving a transaction to another wallet keeps the backup usable ----

    def move(self, tx, **data):
        return Transaction.update_from_json(tx.pk, self.user, {'wallet_id': self.other_wallet.pk, **data})

    def assert_backup_restores(self):
        backup = self.client.get('/api/account/backup/').json()
        response = self.client.post(
            '/api/account/backup/', {'password': 'Review@2026!', 'backup': backup}, format='json')
        self.assertEqual(response.status_code, 201, response.content)

    def test_moving_drops_the_old_wallets_label(self):
        self.assertIsNone(self.move(self.transaction()).label)
        self.assert_backup_restores()

    def test_label_is_kept_without_a_move_and_can_be_set_with_one(self):
        tx = self.transaction()
        same = Transaction.update_from_json(tx.pk, self.user, {'wallet_id': self.wallet.pk, 'title': 'New'})
        self.assertEqual(same.label, self.label)
        new_label = CustomLabel.objects.create(wallet=self.other_wallet, name='Home', color='#445566')
        self.assertEqual(self.move(tx, label_id=new_label.pk).label, new_label)

    def test_moving_a_generated_occurrence_or_its_schedule_keeps_the_link(self):
        for moves_schedule in (True, False):
            with self.subTest(moves_schedule=moves_schedule):
                base = self.schedule()
                process_due_recurring_transactions(D(2026, 3, 10))
                child = Transaction.objects.filter(base_transaction=base).first()
                self.move(base if moves_schedule else child)
                child.refresh_from_db()
                self.assertEqual(child.base_transaction_id, base.pk)
                self.assertEqual(process_due_recurring_transactions(D(2026, 3, 10))['generated_count'], 0)
                self.assert_backup_restores()

    # --- unexpected errors are logged, expected ones are not ---------------

    def register(self, **fields):
        return APIClient().post('/api/register/', {
            'email': 'new@example.com', 'password': 'Review@2026!', 'firstName': 'An', 'lastName': 'Vo', **fields,
        }, format='json')

    def test_register_blames_the_email_only_for_a_duplicate(self):
        create = 'hubModels.models.HubUser.objects.create_user'
        with patch(create, side_effect=IntegrityError):
            response = self.register()
        self.assertEqual(response.status_code, 400)
        self.assertIn('Email', response.json()['message'])

        with patch(create, side_effect=RuntimeError('db down')), self.assertLogs('hubAPI.views', 'ERROR') as logs:
            response = self.register()
        self.assertEqual(response.status_code, 500)
        self.assertNotIn('Email', response.json()['message'])
        self.assertIn('db down', logs.output[0])

    def test_register_rejects_values_too_long_for_the_database(self):
        for fields in ({'firstName': 'a' * 31}, {'lastName': 'a' * 31},
                       {'email': 'a@' + '.'.join(['b' * 60] * 5) + '.com'}):
            with self.subTest(fields=fields):
                self.assertEqual(self.register(**fields).status_code, 400)

    def test_ocr_logs_only_unexpected_errors(self):
        for url in ('/api/import/preview/', '/api/import/'):
            for error, logged in ((InvoiceProcessingException(), False), (RuntimeError('ocr bug'), True)):
                with self.subTest(url=url, error=error), \
                        patch('hubAPI.views.InvoiceImporter.process_file', side_effect=error), \
                        patch('hubAPI.views.logger') as logger:
                    self.client.post(url, {'files[]': SimpleUploadedFile('a.png', b'x')}, format='multipart',
                                     HTTP_IDEMPOTENCY_KEY='0d5f4f0e-7f0b-4b7e-9d43-0d9d2b3a1c11')
                    self.assertEqual(logger.exception.called, logged)

    def test_budget_impact_rejects_a_bad_date(self):
        response = self.client.post('/api/budgets/check-impact/', {
            'label_id': self.label.pk, 'value': 10, 'date': 'not-a-date'}, format='json')
        self.assertEqual(response.status_code, 400)

    def test_rebalance_failure_is_logged_and_undone(self):
        other = CustomLabel.objects.create(wallet=self.wallet, name='Fun', color='#445566')
        source, target = (CategoryBudget.objects.create(
            wallet=self.wallet, label=label, month=1, year=2026, amount=100) for label in (self.label, other))
        original = CategoryBudget.save

        def fail_on_target(budget, *args, **kwargs):
            if budget.pk == target.pk:
                raise RuntimeError('disk full')
            return original(budget, *args, **kwargs)

        with patch.object(CategoryBudget, 'save', fail_on_target), self.assertLogs('hubAPI.views', 'ERROR'):
            response = self.client.post('/api/budgets/rebalance/', {
                'from_label_id': self.label.pk, 'to_label_id': other.pk, 'amount': 10,
                'month': 1, 'year': 2026}, format='json')
        self.assertEqual(response.status_code, 500)
        source.refresh_from_db()
        self.assertEqual(source.amount, 100)

    # --- a recurring transaction always has a schedule ---------------------

    def test_turning_recurrence_on_requires_an_interval(self):
        tx = self.transaction()
        for data in ({}, {'amount': 1}, {'duration': 'MONTHS'}):
            with self.subTest(data=data), self.assertRaises(ValidationError):
                self.update(tx, recurrent=True, **data)
        tx.refresh_from_db()
        self.assertFalse(tx.recurrent)
        self.assertEqual(self.update(tx, recurrent=True, amount=1, duration='MONTHS').recurrency.amount, 1)
        # With a schedule in place, other edits do not need to repeat it.
        self.assertEqual(self.update(tx, recurrent=True, title='New').recurrency.duration, 'MONTHS')

    def test_a_row_already_missing_its_schedule_can_still_be_renamed(self):
        self.assertEqual(self.update(self.transaction(recurrent=True), title='New').title, 'New')

    def update(self, tx, **data):
        return Transaction.update_from_json(tx.pk, self.user, data)

    # --- report dates ------------------------------------------------------

    def summary(self, start, end):
        return self.client.get(f'/api/reports/summary/?start_date={start}&end_date={end}')

    def test_reports_reject_years_outside_2000_to_2100(self):
        for start, end in (('0001-01-01', '2026-01-31'), ('1999-12-31', '2026-01-31'),
                           ('2026-01-01', '2101-01-01'), ('9999-12-01', '9999-12-31')):
            for path in ('summary/', 'transactions/', 'export/csv/', 'export/excel/', 'export/pdf/'):
                with self.subTest(start=start, end=end, path=path):
                    response = self.client.get(f'/api/reports/{path}?start_date={start}&end_date={end}')
                    self.assertEqual(response.status_code, 400)
        self.assertEqual(self.summary('2000-01-01', '2000-01-31').status_code, 200)

    def test_report_queries_do_not_grow_with_the_range(self):
        def count(start, end):
            with CaptureQueriesContext(connection) as queries:
                self.assertEqual(self.summary(start, end).status_code, 200)
            return len(queries)

        self.assertEqual(count('2000-01-01', '2100-12-31'), count('2026-01-01', '2026-01-31'))

    def test_monthly_trends_follow_the_users_cycle(self):
        for day in range(29):
            self.transaction(date=D(2026, 1, 15) + datetime.timedelta(days=day * 2), value=Decimal(day + 1) / 4)
            self.transaction(date=D(2026, 1, 15) + datetime.timedelta(days=day * 2), value=day + 1, type='EARNING')
        for start_day in (1, 10, 28):
            self.user.monthly_cycle_start_day = start_day
            self.user.save()
            trends = self.summary('2026-02-01', '2026-03-20').json()['monthly_trends']
            self.assertGreaterEqual(len(trends), 6)
            for month in trends:
                with self.subTest(start_day=start_day, month=month['label']):
                    first, last = cycle_bounds(month['year'], month['month'], start_day)
                    rows = list(Transaction.objects.filter(date__range=(first, min(last, D(2026, 3, 20)))))
                    income = sum((tx.value for tx in rows if tx.type == 'EARNING'), Decimal(0))
                    expense = sum((tx.value for tx in rows if tx.type == 'EXPENSE'), Decimal(0))
                    self.assertEqual((month['income'], month['expense'], month['net']),
                                     (f'{income:.2f}', f'{expense:.2f}', f'{income - expense:.2f}'))

    # --- uploads -----------------------------------------------------------

    def test_heic_is_refused_with_the_supported_formats(self):
        response = self.client.post(
            '/api/import/preview/', {'files[]': SimpleUploadedFile('a.heic', b'x')}, format='multipart')
        self.assertEqual(response.status_code, 400)
        self.assertIn('không được hỗ trợ', response.json()['message'])
