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

    def test_pdf_export_escapes_xml_characters_in_user_strings(self):
        from django.utils import timezone
        from hubModels.models import CustomLabel
        self.user.first_name = "A & B"
        self.user.last_name = "<VIP>"
        self.user.save(update_fields=["first_name", "last_name"])
        self.wallet.name = "Ví <Chính> & Dự phòng"
        self.wallet.save(update_fields=["name"])
        label = CustomLabel.objects.create(wallet=self.wallet, name="Ăn & Uống <Ngoài>", color="#123456")
        self.factory.create_transaction_filled(
            wallet=self.wallet,
            title="Cà phê A & B <Note>",
            label=label,
            value=100000,
            type="EXPENSE",
            date=timezone.localdate(),
        )
        resp = self.client.get("/api/reports/export/pdf/")
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(resp["Content-Type"], "application/pdf")
