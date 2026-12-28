import csv
import sqlite3
import stat
import tempfile
from datetime import date
from decimal import Decimal
from pathlib import Path
from unittest.mock import Mock, patch

from PIL import Image
from django.core.management import call_command, CommandError
from django.db import connection
from django.test import SimpleTestCase, TestCase, TransactionTestCase
from rest_framework.test import APIClient

from hubModels.models import (
    HubUser, Wallet, Transaction, CustomLabel, CategoryBudget, TransferTransaction,
    CreditCardDetails, DebtLoan, DebtPayment, SavingPlan, SavingPlanContribution,
)


class ProductReadinessTests(TestCase):
    def setUp(self):
        self.user = HubUser.objects.create_user(
            'Review', 'User', 'review@example.com', 'Review@2026!')
        self.client = APIClient()
        self.client.force_authenticate(self.user)

    def test_registration_rejects_weak_password_without_creating_wallet(self):
        response = self.client.post('/api/register/', {
            'email': 'weak@example.com', 'password': 'x',
            'firstName': 'Review', 'lastName': 'User',
        }, format='json')
        self.assertEqual(response.status_code, 400)
        self.assertFalse(HubUser.objects.filter(
            email='weak@example.com').exists())

    def test_cycle_preference_is_persisted_and_validated(self):
        response = self.client.patch(
            '/api/profile/', {'monthly_cycle_start_day': 25}, format='json')
        self.assertEqual(response.status_code, 200)
        self.assertEqual(self.client.get(
            '/api/profile/').data.get('monthly_cycle_start_day'), 25)
        for invalid in (0, 29, True, '25'):
            response = self.client.patch(
                '/api/profile/', {'monthly_cycle_start_day': invalid}, format='json')
            self.assertEqual(response.status_code, 400)

    def test_budget_month_uses_cycle_instead_of_calendar_month(self):
        self.client.patch(
            '/api/profile/', {'monthly_cycle_start_day': 25}, format='json')
        wallet = self.user.get_wallet()
        label = CustomLabel.objects.create(
            wallet=wallet, name='Food', color='#112233')
        CategoryBudget.objects.create(
            wallet=wallet, label=label, amount=1000, month=11, year=2026)
        for tx_date, value in ((date(2026, 11, 24), 10), (date(2026, 11, 25), 20),
                               (date(2026, 12, 24), 30), (date(2026, 12, 25), 40)):
            Transaction.objects.create(wallet=wallet, label=label, title='Food', value=value,
                                       date=tx_date, type='EXPENSE')
        response = self.client.get('/api/budgets/summary/?month=11&year=2026')
        self.assertEqual(response.status_code, 200)
        self.assertEqual(Decimal(response.data['total_spent']), Decimal('50'))
        budgets = self.client.get('/api/budgets/?month=11&year=2026').data
        self.assertEqual(Decimal(budgets[0]['spent']), Decimal('50'))

    def test_new_transaction_updates_selected_wallet_by_default(self):
        second = Wallet.objects.create(
            user=self.user, name='Bank', current_amount=1000)
        response = self.client.post('/api/transaction/', {
            'title': 'Lunch', 'value': 100, 'date': '2026-11-23', 'type': 'EXPENSE',
        }, format='json', HTTP_X_WALLET_ID=str(second.pk))
        self.assertEqual(response.status_code, 200)
        second.refresh_from_db()
        self.assertEqual(second.current_amount, Decimal('900'))
        self.assertEqual(self.user.get_wallet().current_amount, Decimal('0'))
        self.assertEqual(len(self.client.get('/api/transactions/').data), 0)
        self.assertEqual(len(self.client.get(
            '/api/transactions/', HTTP_X_WALLET_ID=str(second.pk)).data), 1)

    def test_foreign_wallet_cannot_be_selected(self):
        other = HubUser.objects.create_user(
            'Other', 'User', 'other@example.com', 'Other@2026!')
        response = self.client.get(
            '/api/wallet/', HTTP_X_WALLET_ID=str(other.get_wallet().pk))
        self.assertEqual(response.status_code, 404)

    def test_labels_are_created_in_selected_wallet(self):
        wallet = Wallet.objects.create(
            user=self.user, name='Bank', current_amount=0)
        response = self.client.post(
            '/api/labels/', {'name': 'Food', 'color': '#112233'}, format='json', HTTP_X_WALLET_ID=str(wallet.pk))
        self.assertEqual(response.status_code, 200)
        self.assertTrue(wallet.labels.filter(name='Food').exists())
        self.assertFalse(self.user.get_wallet().labels.exists())

    def test_transfer_is_not_counted_as_income_or_variable_spending(self):
        source = self.user.get_wallet()
        source.set_balance(1000)
        target = Wallet.objects.create(
            user=self.user, name='Bank', current_amount=0)
        TransferTransaction.execute_transfer(
            self.user, source.pk, target.pk, 100, fee=10)
        source.refresh_from_db()
        self.assertEqual(source.get_monthly_expenses(), Decimal('10'))
        self.assertEqual(target.get_monthly_earnings(), Decimal('0'))

    def test_backup_roundtrip_preserves_balances_and_related_records(self):
        wallet = self.user.get_wallet()
        wallet.set_balance(1000)
        tx = Transaction.create_from_json({'title': 'Rent', 'value': 100, 'date': '2026-11-23',
                                           'type': 'EXPENSE', 'recurrent': True, 'amount': 1, 'duration': 'MONTHS'}, self.user.pk)
        plan = SavingPlan.objects.create(
            wallet=wallet, title='Goal', amount=500)
        SavingPlanContribution.objects.create(user=self.user, saving_plan=plan, amount=50, date=date(
            2026, 11, 23), idempotency_key='original-contribution')
        debt = DebtLoan.objects.create(
            wallet=wallet, person_name='Friend', type='DEBT_BORROWED', principal_amount=200)
        DebtPayment.objects.create(
            debt=debt, amount=20, date=date(2026, 11, 23))
        wallet.refresh_from_db()
        before = wallet.current_amount
        backup_response = self.client.get('/api/account/backup/')
        self.assertEqual(backup_response.status_code, 200)
        backup = backup_response.json()
        self.assertNotIn('password', str(backup))
        response = self.client.post('/api/account/backup/', {
            'password': 'Review@2026!', 'backup': backup,
        }, format='json')
        self.assertEqual(response.status_code, 201, response.data)
        restored = Wallet.objects.filter(
            user=self.user).exclude(pk=wallet.pk).get()
        self.assertEqual(restored.current_amount, before)
        restored_tx = restored.transactions.get()
        self.assertEqual(restored_tx.recurrency.transaction_id, restored_tx.pk)
        self.assertEqual(
            restored.saving_plans.get().contributions.get().amount, 50)
        self.assertEqual(restored.debts.get().payments.get().amount, 20)
        wallet.refresh_from_db()
        self.assertEqual(wallet.current_amount, before)

    def test_backup_restores_payment_wallet_and_accepts_exports_without_new_fields(self):
        wallet = self.user.get_wallet()
        credit_wallet = Wallet.objects.create(user=self.user, name='Card', wallet_type='CREDIT', current_amount=700)
        card = CreditCardDetails.objects.create(wallet=credit_wallet, payment_wallet=wallet, credit_limit=1000)
        tx = Transaction.create_from_import(
            {'value': 100, 'date': '2026-10-11', 'title': 'Receipt'},
            {'wallet_id': wallet.pk, 'invoice_fingerprint': 'a' * 64},
            self.user,
        )
        backup = self.client.get('/api/account/backup/').json()

        def restore(snapshot):
            result = self.client.post('/api/account/backup/', {
                'password': 'Review@2026!', 'backup': snapshot,
            }, format='json')
            self.assertEqual(result.status_code, 201)
            return CreditCardDetails.objects.filter(wallet__user=self.user).order_by('-pk').first()

        restored_card = restore(backup)
        self.assertNotEqual(restored_card.pk, card.pk)
        self.assertNotEqual(restored_card.payment_wallet_id, wallet.pk)
        self.assertEqual(restored_card.payment_wallet.transactions.get().invoice_fingerprint, tx.invoice_fingerprint)

        for record in backup['records']:
            record['fields'].pop('invoice_fingerprint', None)
            record['fields'].pop('payment_wallet', None)
        self.assertIsNone(restore(backup).payment_wallet_id)

    def test_backup_rejects_foreign_references_atomically(self):
        backup = self.client.get('/api/account/backup/').json()
        backup['records'][0]['fields']['user'] = 999
        response = self.client.post(
            '/api/account/backup/', {'password': 'Review@2026!', 'backup': backup}, format='json')
        self.assertEqual(response.status_code, 400)
        self.assertEqual(Wallet.objects.filter(user=self.user).count(), 1)

    def test_backup_rejects_card_statement_day_above_28(self):
        credit_wallet = Wallet.objects.create(user=self.user, name='Card28', wallet_type='CREDIT', current_amount=700)
        CreditCardDetails.objects.create(wallet=credit_wallet, credit_limit=1000)
        backup = self.client.get('/api/account/backup/').json()
        for record in backup['records']:
            if record['model'] == 'hubModels.creditcarddetails':
                record['fields']['statement_day'] = 30
        response = self.client.post(
            '/api/account/backup/', {'password': 'Review@2026!', 'backup': backup}, format='json')
        self.assertEqual(response.status_code, 400)

    def test_account_delete_requires_password_and_preserves_other_accounts(self):
        other = HubUser.objects.create_user(
            'Other', 'User', 'other@example.com', 'Other@2026!')
        response = self.client.post(
            '/api/account/delete/', {'password': 'wrong', 'confirm_email': self.user.email}, format='json')
        self.assertEqual(response.status_code, 400)
        response = self.client.post(
            '/api/account/delete/', {'password': 'Review@2026!', 'confirm_email': self.user.email}, format='json')
        self.assertEqual(response.status_code, 204)
        self.assertFalse(HubUser.objects.filter(pk=self.user.pk).exists())
        self.assertTrue(Wallet.objects.filter(user=other).exists())

    def test_account_actions_recheck_password_after_a_concurrent_reset(self):
        from django.contrib.auth.hashers import make_password
        HubUser.objects.filter(pk=self.user.pk).update(
            password=make_password('NewPrivate-927!'))
        # force_authenticate deliberately retains the pre-reset user instance.
        response = self.client.post('/api/account/delete/', {
            'password': 'Review@2026!', 'confirm_email': self.user.email,
        }, format='json')
        self.assertEqual(response.status_code, 400)
        self.assertTrue(HubUser.objects.filter(pk=self.user.pk).exists())

    def test_ocr_does_not_send_images_to_cloud_without_explicit_consent(self):
        from hubModels.importer import InvoiceImporter
        import tempfile
        with tempfile.NamedTemporaryFile(suffix='.png') as image:
            Image.new('RGB', (100, 50), 'white').save(image.name)
            with patch('hubModels.importer.extract_with_gemini', return_value={'value': 100, 'date': '2026-11-23'}) as cloud, patch('hubModels.importer.get_ocr_passes', return_value=['100.000 VND 23/11/2026']):
                InvoiceImporter(image.name).process_file()
                cloud.assert_not_called()
                InvoiceImporter(image.name, allow_cloud=True).process_file()
                cloud.assert_called_once()

    def test_gemini_tries_the_next_model_and_parses_fenced_json(self):
        from types import SimpleNamespace
        from hubModels.importer import extract_with_gemini
        import tempfile
        reply = SimpleNamespace(text='```json\n{"value": 850000, "date": "2026-10-11", "title": "Tien dien", "recipient": null}\n```')
        with tempfile.NamedTemporaryFile(suffix='.png') as image, \
                self.settings(GEMINI_API_KEY='AIza-test'), patch('hubModels.importer.genai.Client') as client:
            Image.new('RGB', (100, 50), 'white').save(image.name)
            generate = client.return_value.models.generate_content
            generate.side_effect = [RuntimeError('model retired'), reply]
            self.assertEqual(extract_with_gemini(image.name),
                             {'value': 850000, 'date': '2026-10-11', 'title': 'Tien dien'})
            self.assertEqual(generate.call_count, 2)

    def test_debt_payment_on_second_wallet_does_not_touch_primary_wallet(self):
        wallet = Wallet.objects.create(
            user=self.user, name='Bank', current_amount=1000)
        payload = {'person_name': 'Friend', 'type': 'DEBT_BORROWED', 'principal_amount': 500,
                   'start_date': '2026-11-23', 'update_wallet': False}
        response = self.client.post(
            '/api/debts/', payload, format='json', HTTP_X_WALLET_ID=str(wallet.pk))
        self.assertEqual(response.status_code, 201)
        debt_id = response.data['id']
        payment = self.client.post(f'/api/debts/{debt_id}/payments/', {
                                   'amount': 100, 'update_wallet': True}, format='json', HTTP_X_WALLET_ID=str(wallet.pk))
        self.assertEqual(payment.status_code, 201)
        wallet.refresh_from_db()
        self.assertEqual(wallet.current_amount, 900)
        self.assertEqual(self.user.get_wallet().current_amount, 0)

    def test_credit_payment_rejects_overpayment_atomically(self):
        source = self.user.get_wallet()
        source.set_balance(1000)
        credit = Wallet.objects.create(
            user=self.user, name='Card', wallet_type='CREDIT', current_amount=900)
        CreditCardDetails.objects.create(wallet=credit, credit_limit=1000)
        response = self.client.post('/api/credit-cards/pay/', {
                                    'from_wallet_id': source.pk, 'credit_wallet_id': credit.pk, 'amount': 101}, format='json')
        self.assertEqual(response.status_code, 400)
        source.refresh_from_db()
        credit.refresh_from_db()
        self.assertEqual(source.current_amount, 1000)
        self.assertEqual(credit.current_amount, 900)

    def test_wallet_creation_and_deletion_guards(self):
        created = self.client.post(
            '/api/wallets/', {'name': 'Bank', 'current_amount': 0}, format='json')
        self.assertEqual(created.status_code, 201)
        wallet_id = created.data['id']
        self.assertEqual(self.client.delete(
            f'/api/wallets/{wallet_id}/').status_code, 204)
        self.assertEqual(self.client.delete(
            f'/api/wallets/{self.user.get_wallet().pk}/').status_code, 400)

    def test_forecast_csv_contains_only_selected_wallet_variable_spending(self):
        wallet = self.user.get_wallet()
        Transaction.objects.create(wallet=wallet, title='Lunch', type='EXPENSE', value=100,
                                   update_wallet=True, date=date(2026, 11, 23))
        Transaction.objects.create(wallet=wallet, title='Internal transfer', type='EXPENSE', value=900,
                                   is_transfer=True, date=date(2026, 11, 23))
        with patch('hubAPI.forecast_views.timezone.localdate', return_value=date(2026, 11, 23)):
            response = self.client.get('/api/forecast/history.csv')
        self.assertEqual(response.status_code, 200)
        self.assertIn('2026-11-23,100.00,EXPENSE', response.content.decode())
        self.assertNotIn('Lunch', response.content.decode())
        self.assertNotIn(self.user.email, response.content.decode())

    def test_localized_forecast_exports_open_in_backtest(self):
        from hubModels.management.commands.forecast_backtest import normalize_daily_spend

        wallet = self.user.get_wallet()
        Transaction.objects.create(wallet=wallet, title='Lunch', type='EXPENSE', value=Decimal('100.25'),
                                   update_wallet=True, date=date(2026, 11, 23))
        for language, columns, prefix in (
            ('vi', ('Ngày', 'Chi tiêu biến đổi (VND)'), 'chi-tieu-bien-doi'),
            ('en', ('Date', 'Variable spending (VND)'), 'variable-spending'),
        ):
            with self.subTest(language=language), patch('hubAPI.forecast_views.timezone.localdate', return_value=date(2026, 11, 24)):
                response = self.client.get('/api/forecast/history.csv', {'lang': language})
                self.assertEqual(response.status_code, 200)
                self.assertEqual(response['Content-Disposition'],
                                 f'attachment; filename="moneymanager-{prefix}_2026-11-23_2026-11-24.csv"')
                self.assertTrue(response.content.startswith(b'\xef\xbb\xbf'))
                lines = response.content.decode('utf-8-sig').splitlines()
                self.assertEqual(lines[0], ','.join(columns))
                daily, stats = normalize_daily_spend(list(csv.DictReader(lines)))
                self.assertEqual(daily, [(date(2026, 11, 23), Decimal('100.25')), (date(2026, 11, 24), Decimal('0.00'))])
                self.assertEqual(stats['rows_excluded'], 0)

    def test_forecast_history_excel_export_has_kpis_cache_and_chart(self):
        from io import BytesIO
        import openpyxl

        wallet = self.user.get_wallet()
        Transaction.objects.create(wallet=wallet, title='Lunch', type='EXPENSE', value=Decimal('150000.00'),
                                   update_wallet=True, date=date(2026, 11, 22))
        Transaction.objects.create(wallet=wallet, title='Coffee', type='EXPENSE', value=Decimal('50000.00'),
                                   update_wallet=True, date=date(2026, 11, 23))
        with patch('hubAPI.forecast_views.timezone.localdate', return_value=date(2026, 11, 24)):
            response = self.client.get('/api/forecast/history.xlsx', {'lang': 'vi'})
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response['Content-Type'], 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
        self.assertEqual(response['Content-Disposition'],
                         'attachment; filename="moneymanager-chi-tieu-bien-doi_2026-11-22_2026-11-24.xlsx"')
        wb_f = openpyxl.load_workbook(BytesIO(response.content), data_only=False)
        wb_v = openpyxl.load_workbook(BytesIO(response.content), data_only=True)
        ws = wb_f.active
        self.assertEqual(ws.views.sheetView[0].showGridLines, False)
        self.assertEqual(ws.freeze_panes, 'A9')
        self.assertEqual(ws['A9'].number_format, 'dd/mm/yyyy')
        self.assertEqual(wb_v.active['A5'].value, 200000.0)
        self.assertEqual(wb_v.active['E5'].value, 150000.0)
        self.assertEqual(wb_v.active['H5'].value, 2)
        self.assertEqual(len(ws._charts), 1)

    def test_report_defaults_use_saved_monthly_cycle(self):
        self.user.monthly_cycle_start_day = 25
        self.user.save(update_fields=['monthly_cycle_start_day'])
        response = self.client.get('/api/reports/summary/')
        from hubModels.cycles import current_cycle
        start, end = current_cycle(25)
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data['period']
                         ['start_date'], start.isoformat())
        self.assertEqual(response.data['period']['end_date'], end.isoformat())

    def test_budget_summary_excludes_internal_transfers_and_defaults_to_cycle(self):
        from hubModels.cycles import cycle_month
        from hubModels.models import CustomLabel, CategoryBudget, TransferTransaction
        self.user.monthly_cycle_start_day = 25
        self.user.save(update_fields=['monthly_cycle_start_day'])
        source = self.user.get_wallet()
        source.set_balance(5000000)
        dest = Wallet.objects.create(user=self.user, name='Savings', wallet_type='SAVINGS', current_amount=0)
        label = CustomLabel.objects.create(wallet=source, name='Food', color='#123456')

        with patch('hubModels.models.timezone.localdate', return_value=date(2026, 12, 4)), \
             patch('hubAPI.views.timezone.localdate', return_value=date(2026, 12, 4)):
            created = self.client.post('/api/budgets/', {'label_id': label.pk, 'amount': 1000000}, format='json')
            self.assertEqual(created.status_code, 201)
            self.assertEqual((created.data['year'], created.data['month']), cycle_month(date(2026, 12, 4), 25))

            TransferTransaction.execute_transfer(
                user=self.user, from_wallet_id=source.pk, to_wallet_id=dest.pk,
                amount=Decimal('2000000'), fee=Decimal('5000'), tx_date=date(2026, 12, 4),
            )
            summary = self.client.get('/api/budgets/summary/')
            self.assertEqual(summary.status_code, 200)
            self.assertEqual(Decimal(summary.data['total_monthly_expenses']), Decimal('5000.00'))
            self.assertEqual(Decimal(summary.data['unbudgeted_spent']), Decimal('5000.00'))

    def test_delete_transfer_transaction_returns_400_not_500(self):
        source = self.user.get_wallet()
        source.set_balance(1000000)
        dest = Wallet.objects.create(user=self.user, name='Dest', current_amount=0)
        from hubModels.models import TransferTransaction
        TransferTransaction.execute_transfer(user=self.user, from_wallet_id=source.pk, to_wallet_id=dest.pk, amount=Decimal('100000'))
        transfer_tx = source.transactions.filter(is_transfer=True).first()
        response = self.client.delete(f'/api/transaction/{transfer_tx.pk}')
        self.assertEqual(response.status_code, 400)

    def test_scheduled_jobs_endpoint_requires_admin_and_validates_limit(self):
        self.assertEqual(self.client.get('/api/scheduled-jobs/').status_code, 403)
        self.user.is_staff = True
        self.user.save(update_fields=['is_staff'])
        self.assertEqual(self.client.get('/api/scheduled-jobs/?limit=-1').status_code, 200)
        self.assertEqual(self.client.get('/api/scheduled-jobs/?limit=abc').status_code, 200)

    def test_ocr_short_circuits_once_amount_and_date_found(self):
        from hubModels.importer import InvoiceImporter
        calls = []

        def fake_passes(_path, _deadline):
            calls.append('pass1')
            yield 'So tien: 250.000 VND Ngay: 04/12/2026'
            calls.append('pass2')
            yield 'So tien: 250.000 VND Ngay: 04/12/2026'

        with tempfile.NamedTemporaryFile(suffix='.png') as image:
            Image.new('RGB', (100, 50), 'white').save(image.name)
            with patch('hubModels.importer.get_ocr_passes', side_effect=fake_passes):
                result = InvoiceImporter(image.name).process_file()
        self.assertEqual(result['value'], 250000.0)
        self.assertEqual(calls, ['pass1'])


class DatabaseBackupCommandTests(TransactionTestCase):
    def test_sqlite_snapshot_restores_original_data_and_refuses_overwrite(self):
        if connection.vendor != 'sqlite':
            self.skipTest(
                'SQLite online backup exercise; PostgreSQL restore is verified separately.')
        user = HubUser.objects.create_user(
            'Backup', 'User', 'snapshot@example.com', 'Private-482!')
        wallet = user.get_wallet()
        wallet.set_balance(1000)
        with tempfile.TemporaryDirectory() as directory:
            output = Path(directory) / 'backup.sqlite3'
            call_command('backup_database', output=str(output), verbosity=0)
            self.assertEqual(stat.S_IMODE(output.stat().st_mode), 0o600)
            wallet.set_balance(900)
            with sqlite3.connect(output) as snapshot:
                balance = snapshot.execute(
                    'SELECT current_amount FROM "hubModels_wallet" WHERE id=?', (wallet.pk,)).fetchone()[0]
            self.assertEqual(balance, 1000)
            original = output.read_bytes()
            with self.assertRaises(CommandError):
                call_command('backup_database',
                             output=str(output), verbosity=0)
            self.assertEqual(output.read_bytes(), original)


class BackupClientCompatibilityTests(SimpleTestCase):
    def test_incompatible_pg_dump_is_rejected_before_dumping_or_publishing_file(self):
        fake_connection = Mock(vendor='postgresql', pg_version=150000, settings_dict={
            'PASSWORD': 'test-only-password', 'USER': 'test_user', 'NAME': 'test_db',
        })
        result = Mock(stdout=b'pg_dump (PostgreSQL) 17.4\n')
        with tempfile.TemporaryDirectory() as directory:
            output = Path(directory) / 'backup.dump'
            with patch('hubModels.management.commands.backup_database.connection', fake_connection), patch('hubModels.management.commands.backup_database.subprocess.run', return_value=result) as process:
                with self.assertRaises(CommandError):
                    call_command('backup_database', output=str(output))
                self.assertEqual(process.call_count, 1)
                self.assertNotIn('test-only-password',
                                 str(process.call_args.args))
            self.assertFalse(output.exists())
            self.assertFalse(list(Path(directory).iterdir()))
