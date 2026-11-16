import datetime
from decimal import Decimal
from django.test import TestCase
from rest_framework.test import APIClient
from hubModels.models import Wallet, Transaction
from hubModels.factory import TransactionFactory

class ReportPDFExportTestCase(TestCase):
    def setUp(self):
        self.factory = TransactionFactory()
        self.user = self.factory.create_user()
        self.client = APIClient()
        self.client.force_authenticate(user=self.user)

        self.wallet = self.user.get_wallet()
        self.wallet.current_amount = Decimal("5000000.00")
        self.wallet.save()

        self.factory.create_transaction_filled(
            wallet=self.wallet,
            value=500000,
            type="EXPENSE",
            date=datetime.date.today()
        )

    def test_pdf_export_endpoint(self):
        """Kiểm thử endpoint xuất báo cáo tài chính PDF ReportLab."""
        url = "/api/reports/export/pdf/"
        resp = self.client.get(url)
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(resp["Content-Type"], "application/pdf")
        self.assertIn("attachment; filename=", resp["Content-Disposition"])
        self.assertGreater(len(resp.content), 1000)
