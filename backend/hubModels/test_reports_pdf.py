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
        # Confirm Unicode TTF font is embedded so Vietnamese diacritics render cleanly
        self.assertIn(b"DejaVuSans", resp.content)

    def test_excel_net_formula_and_filtered_summary_consistency(self):
        from io import BytesIO
        import openpyxl
        from hubModels.models import CustomLabel

        food = CustomLabel.objects.create(wallet=self.wallet, name="Ăn uống", color="#112233")
        other_label = CustomLabel.objects.create(wallet=self.wallet, name="Di chuyển", color="#445566")
        today = datetime.date.today()
        self.factory.create_transaction_filled(self.wallet, label=food, value=200000, type="EXPENSE", date=today)
        self.factory.create_transaction_filled(self.wallet, label=other_label, value=800000, type="EXPENSE", date=today)
        self.factory.create_transaction_filled(self.wallet, label=food, value=1000000, type="EARNING", date=today)

        # Excel uses 2 styled sheets, real dates, live SUMIF formulas, cached values, and charts
        excel_resp = self.client.get(f"/api/reports/export/excel/?start_date={today}&end_date={today}")
        self.assertEqual(excel_resp.status_code, 200)
        wb_f = openpyxl.load_workbook(BytesIO(excel_resp.content), data_only=False)
        wb_v = openpyxl.load_workbook(BytesIO(excel_resp.content), data_only=True)
        self.assertEqual(wb_f.sheetnames, ["Báo cáo tài chính", "Tổng quan & Biểu đồ"])
        ws = wb_f.active
        self.assertEqual(ws.views.sheetView[0].showGridLines, False)
        self.assertEqual(ws.freeze_panes, "A9")
        self.assertIsNotNone(ws.auto_filter.ref)
        self.assertEqual(ws["B9"].number_format, "dd/mm/yyyy")
        self.assertIn("SUMIF(", str(ws["A5"].value))
        self.assertEqual(wb_v.active["A5"].value, 1000000.0)
        self.assertEqual(wb_v.active["C5"].value, 1500000.0)
        self.assertEqual(wb_v.active["E5"].value, -500000.0)
        self.assertEqual(len(wb_f["Tổng quan & Biểu đồ"]._charts), 2)
        last_formula = ws.cell(row=ws.max_row, column=6).value
        self.assertIn("SUMIF(", str(last_formula))
        self.assertIn("Khoản thu", str(last_formula))
        self.assertIn("Khoản chi", str(last_formula))

        # Filtered summary breakdown stays <= 100% and only includes selected label
        summary_resp = self.client.get(f"/api/reports/summary/?start_date={today}&end_date={today}&label_id={food.pk}")
        self.assertEqual(summary_resp.status_code, 200)
        breakdown = summary_resp.json()["category_breakdown"]
        self.assertEqual(len(breakdown), 1)
        self.assertEqual(breakdown[0]["label_id"], food.pk)
        self.assertEqual(breakdown[0]["percentage"], 100.0)

        # PDF export rejects label belonging to another user's wallet
        other_user = self.factory.create_user(email="other-pdf@example.com")
        foreign_label = CustomLabel.objects.create(wallet=other_user.get_wallet(), name="Riêng", color="#000000")
        pdf_resp = self.client.get(f"/api/reports/export/pdf/?label_id={foreign_label.pk}")
        self.assertEqual(pdf_resp.status_code, 404)
