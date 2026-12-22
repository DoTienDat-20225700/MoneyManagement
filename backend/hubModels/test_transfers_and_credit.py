import datetime
from decimal import Decimal

from django.core.exceptions import ValidationError
from django.test import TestCase
from rest_framework.test import APIClient

from hubModels.factory import TransactionFactory
from hubModels.models import (
    CreditCardDetails,
    HubUser,
    ScheduledJobLog,
    Transaction,
    TransferTransaction,
    Wallet,
)


class TransferAndCreditTestCase(TestCase):
    def setUp(self):
        self.factory = TransactionFactory()
        self.user = self.factory.create_user()
        self.client = APIClient()
        self.client.force_authenticate(user=self.user)

        self.wallet_1 = self.user.get_wallet()
        self.wallet_1.name = "Ví Chính"
        self.wallet_1.current_amount = Decimal("5000000.00")
        self.wallet_1.save()

        self.wallet_2 = Wallet.objects.create(
            user=self.user,
            name="Ví Tiết Kiệm",
            wallet_type="SAVINGS",
            current_amount=Decimal("1000000.00"),
        )

    def test_execute_transfer_success_and_conservation(self):
        """Chuyển tiền giữa 2 ví thành công, số dư bảo toàn và sinh 2 transaction."""
        transfer = TransferTransaction.execute_transfer(
            user=self.user,
            from_wallet_id=self.wallet_1.id,
            to_wallet_id=self.wallet_2.id,
            amount=Decimal("2000000.00"),
            fee=Decimal("10000.00"),
            description="Chuyển tiền tiết kiệm tháng này",
        )

        self.wallet_1.refresh_from_db()
        self.wallet_2.refresh_from_db()

        # Ví 1 bị trừ 2.000.000 + 10.000 phí = 2.010.000đ -> còn 2.990.000đ
        self.assertEqual(self.wallet_1.current_amount, Decimal("2990000.00"))
        # Ví 2 được cộng 2.000.000đ -> thành 3.000.000đ
        self.assertEqual(self.wallet_2.current_amount, Decimal("3000000.00"))

        # Kiểm tra bản ghi TransferTransaction
        self.assertEqual(transfer.amount, Decimal("2000000.00"))
        self.assertEqual(transfer.fee, Decimal("10000.00"))
        self.assertEqual(transfer.from_wallet, self.wallet_1)
        self.assertEqual(transfer.to_wallet, self.wallet_2)

        # Kiểm tra lịch sử giao dịch sinh ra trong từng ví
        tx_out = Transaction.objects.filter(wallet=self.wallet_1, type='EXPENSE').first()
        self.assertIsNotNone(tx_out)
        self.assertIn("Ví Tiết Kiệm", tx_out.title)
        self.assertEqual(tx_out.value, Decimal("2010000.00"))

        tx_in = Transaction.objects.filter(wallet=self.wallet_2, type='EARNING').first()
        self.assertIsNotNone(tx_in)
        self.assertIn("Ví Chính", tx_in.title)
        self.assertEqual(tx_in.value, Decimal("2000000.00"))

    def test_execute_transfer_insufficient_balance_rejected(self):
        """Chuyển tiền vượt quá số dư ví nguồn bị chặn với ValidationError."""
        with self.assertRaises(ValidationError):
            TransferTransaction.execute_transfer(
                user=self.user,
                from_wallet_id=self.wallet_2.id,  # Có 1.000.000đ
                to_wallet_id=self.wallet_1.id,
                amount=Decimal("2000000.00"),
            )

    def test_execute_transfer_same_wallet_rejected(self):
        """Không cho phép chuyển tiền từ ví sang chính nó."""
        with self.assertRaises(ValidationError):
            TransferTransaction.execute_transfer(
                user=self.user,
                from_wallet_id=self.wallet_1.id,
                to_wallet_id=self.wallet_1.id,
                amount=Decimal("500000.00"),
            )

    def test_credit_card_details_and_statement_summary(self):
        """Kiểm thử cấu hình thẻ tín dụng và tính toán kỳ sao kê, hạn mức khả dụng."""
        credit_wallet = Wallet.objects.create(
            user=self.user,
            name="Thẻ VCB Visa",
            wallet_type="CREDIT",
            current_amount=Decimal("20000000.00"),  # Hạn mức khả dụng ban đầu
        )
        card = CreditCardDetails.objects.create(
            wallet=credit_wallet,
            credit_limit=Decimal("20000000.00"),
            statement_day=20,
            payment_due_day=5,
            interest_rate=Decimal("18.50"),
        )

        today = datetime.date(2026, 3, 25)
        # Giả lập đã quẹt thẻ chi tiêu 5.000.000đ
        credit_wallet.current_amount = Decimal("15000000.00")
        credit_wallet.save()

        summary = card.get_statement_summary(as_of_date=today)
        self.assertEqual(summary['credit_limit'], Decimal("20000000.00"))
        self.assertEqual(summary['available_credit'], Decimal("15000000.00"))
        self.assertEqual(summary['total_outstanding_debt'], Decimal("5000000.00"))
        self.assertEqual(summary['statement_day'], 20 if 'statement_day' in summary else summary['interest_rate_annual'])
        self.assertEqual(summary['wallet_name'], "Thẻ VCB Visa")

    def test_credit_balance_adjustment_respects_credit_limit(self):
        wallet = Wallet.objects.create(user=self.user, wallet_type='CREDIT', current_amount=700)
        card = CreditCardDetails.objects.create(wallet=wallet, credit_limit=1000)
        headers = {'HTTP_X_WALLET_ID': str(wallet.pk)}
        for amount in ['1500', '-1']:
            response = self.client.put('/api/wallet/', {'value': amount, 'previous': 700}, format='json', **headers)
            self.assertEqual(response.status_code, 422)
        wallet.refresh_from_db()
        self.assertEqual(wallet.current_amount, Decimal('700'))
        self.assertEqual(CreditCardDetails.objects.get(pk=card.pk).get_statement_summary()['total_outstanding_debt'], 300)
        self.assertEqual(self.client.put('/api/wallet/', {'value': '900', 'previous': 700}, format='json', **headers).status_code, 200)

    def test_only_owned_non_credit_wallet_can_pay_statements(self):
        wallet = Wallet.objects.create(user=self.user, wallet_type='CREDIT', current_amount=700)
        card = CreditCardDetails.objects.create(wallet=wallet, credit_limit=1000)
        other_user = self.factory.create_user(email='other-card-owner@example.com')
        for source in (wallet, other_user.get_wallet()):
            response = self.client.patch('/api/credit-cards/', {
                'wallet_id': wallet.pk, 'payment_wallet_id': source.pk,
            }, format='json')
            self.assertEqual(response.status_code, 400)
        response = self.client.patch('/api/credit-cards/', {
            'wallet_id': wallet.pk, 'payment_wallet_id': self.wallet_2.pk,
        }, format='json')
        self.assertEqual(response.status_code, 200)
        card.refresh_from_db()
        self.assertEqual(card.payment_wallet, self.wallet_2)

    def test_scheduled_job_log(self):
        """Kiểm thử lưu vết kiểm toán ScheduledJobLog."""
        from django.utils import timezone
        t1 = timezone.now()
        t2 = t1 + datetime.timedelta(seconds=2, milliseconds=500)
        log = ScheduledJobLog.record_job(
            job_name="test_cron",
            status="SUCCESS",
            started_at=t1,
            finished_at=t2,
            items_processed=15,
            details={"batch": 1},
        )
        self.assertEqual(log.job_name, "test_cron")
        self.assertEqual(log.status, "SUCCESS")
        self.assertEqual(log.items_processed, 15)
        self.assertEqual(log.duration_seconds, Decimal("2.500"))

    def test_transfer_api(self):
        """Kiểm thử TransferAPIView."""
        url = "/api/transfers/"
        resp = self.client.post(url, {
            "from_wallet_id": self.wallet_1.id,
            "to_wallet_id": self.wallet_2.id,
            "amount": "500000.00",
            "description": "API Transfer",
        }, format="json")
        self.assertEqual(resp.status_code, 201)

        get_resp = self.client.get(url)
        self.assertEqual(get_resp.status_code, 200)
        self.assertEqual(len(get_resp.json()["transfers"]), 1)

    def test_statement_summary_excludes_transfers_and_accounts_for_unbilled_refunds(self):
        """Sao kê tách đúng unbilled khi có hoàn tiền sau ngày chốt và loại bỏ giao dịch chuyển tiền."""
        credit_wallet = Wallet.objects.create(
            user=self.user, name="Thẻ Techcombank", wallet_type="CREDIT", current_amount=Decimal("20000000.00"),
        )
        card = CreditCardDetails.objects.create(
            wallet=credit_wallet, credit_limit=Decimal("20000000.00"), statement_day=20, payment_due_day=5,
        )
        # Dư nợ đã chốt sao kê trước ngày 20/03 = 5.000.000đ
        Transaction.create_from_json({
            'wallet_id': credit_wallet.id,
            'title': 'Chi kỳ trước',
            'value': '5000000.00',
            'type': 'EXPENSE',
            'date': '2026-03-10',
            'updateWallet': True,
        }, self.user.pk)
        # Chi sau ngày chốt sao kê 2.000.000đ và hoàn tiền 1.000.000đ -> unbilled ròng = 1.000.000đ
        Transaction.create_from_json({
            'wallet_id': credit_wallet.id,
            'title': 'Mua sắm kỳ mới',
            'value': '2000000.00',
            'type': 'EXPENSE',
            'date': '2026-03-22',
            'updateWallet': True,
        }, self.user.pk)
        Transaction.create_from_json({
            'wallet_id': credit_wallet.id,
            'title': 'Hoàn tiền đơn hàng',
            'value': '1000000.00',
            'type': 'EARNING',
            'date': '2026-03-24',
            'updateWallet': True,
        }, self.user.pk)

        # Thanh toán bớt 2.000.000đ cho thẻ -> sinh tx is_transfer=True không được tính vào unbilled
        TransferTransaction.execute_transfer(
            user=self.user,
            from_wallet_id=self.wallet_1.id,
            to_wallet_id=credit_wallet.id,
            amount=Decimal("2000000.00"),
            tx_date=datetime.date(2026, 3, 24),
        )

        credit_wallet.refresh_from_db()
        summary = card.get_statement_summary(as_of_date=datetime.date(2026, 3, 25))
        self.assertEqual(summary['total_outstanding_debt'], Decimal('4000000.00'))
        self.assertEqual(summary['unbilled_balance'], Decimal('1000000.00'))
        self.assertEqual(summary['billed_statement_balance'], Decimal('3000000.00'))

    def test_transfer_out_from_credit_wallet_rejected(self):
        """Không cho phép chuyển tiền từ thẻ tín dụng sang ví khác."""
        credit_wallet = Wallet.objects.create(
            user=self.user, name="Thẻ Visa", wallet_type="CREDIT", current_amount=Decimal("10000000.00"),
        )
        CreditCardDetails.objects.create(wallet=credit_wallet, credit_limit=Decimal("10000000.00"))
        with self.assertRaises(ValidationError):
            TransferTransaction.execute_transfer(
                user=self.user,
                from_wallet_id=credit_wallet.id,
                to_wallet_id=self.wallet_1.id,
                amount=Decimal("1000000.00"),
            )

    def test_statement_due_date_same_month_when_due_day_after_statement_day(self):
        """Thẻ chốt ngày 5, hạn ngày 20 phải đến hạn trong cùng tháng (không cộng thêm 1 tháng)."""
        credit_wallet = Wallet.objects.create(
            user=self.user, name="Thẻ VPBank", wallet_type="CREDIT", current_amount=Decimal("10000000.00"),
        )
        card = CreditCardDetails.objects.create(
            wallet=credit_wallet, credit_limit=Decimal("10000000.00"), statement_day=5, payment_due_day=20,
        )
        summary = card.get_statement_summary(as_of_date=datetime.date(2026, 3, 10))
        self.assertEqual(summary['latest_closed_statement'], '2026-03-05')
        self.assertEqual(summary['payment_due_date'], '2026-03-20')

        card.statement_day = 20
        card.payment_due_day = 20
        card.save(update_fields=['statement_day', 'payment_due_day'])
        summary_equal = card.get_statement_summary(as_of_date=datetime.date(2026, 3, 25))
        self.assertEqual(summary_equal['payment_due_date'], '2026-04-20')

    def test_statement_unbilled_ignores_non_wallet_transactions(self):
        """Giao dịch lịch sử update_wallet=False không được làm sai lệch unbilled/billed."""
        credit_wallet = Wallet.objects.create(
            user=self.user, name="Thẻ ACB", wallet_type="CREDIT", current_amount=Decimal("20000000.00"),
        )
        card = CreditCardDetails.objects.create(
            wallet=credit_wallet, credit_limit=Decimal("20000000.00"), statement_day=20, payment_due_day=5,
        )
        Transaction.create_from_json({
            'wallet_id': credit_wallet.id, 'title': 'Chi kỳ trước', 'value': '3000000.00',
            'type': 'EXPENSE', 'date': '2026-03-10', 'updateWallet': True,
        }, self.user.pk)
        Transaction.create_from_json({
            'wallet_id': credit_wallet.id, 'title': 'Chi lịch sử không trừ ví', 'value': '1000000.00',
            'type': 'EXPENSE', 'date': '2026-03-22', 'updateWallet': False,
        }, self.user.pk)
        credit_wallet.refresh_from_db()
        summary = card.get_statement_summary(as_of_date=datetime.date(2026, 3, 25))
        self.assertEqual(summary['unbilled_balance'], Decimal('0.00'))
        self.assertEqual(summary['billed_statement_balance'], Decimal('3000000.00'))
