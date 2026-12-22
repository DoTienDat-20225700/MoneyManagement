from dateutil.relativedelta import relativedelta
from .utils import request_wallet
from hubModels.cycles import cycle_bounds, cycle_month, current_cycle
import csv
import os
from datetime import date, timedelta
from decimal import Decimal
from io import BytesIO, StringIO
from xml.sax.saxutils import escape

from django.db import models
from django.db.models import Count, Q, Sum
from django.http import HttpResponse
from django.utils import timezone
import openpyxl
from openpyxl.chart import BarChart, Reference
from openpyxl.chart.label import DataLabelList
from openpyxl.chart.series import DataPoint
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.utils import get_column_letter
from openpyxl.worksheet.page import PageMargins
from reportlab.lib.pagesizes import A4
from reportlab.lib import colors
from reportlab.platypus import SimpleDocTemplate, Paragraph, Spacer, Table, TableStyle
from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfgen import canvas


def _register_pdf_fonts():
    fonts_dir = os.path.join(os.path.dirname(__file__), 'fonts')
    regular_path = os.path.join(fonts_dir, 'DejaVuSans.ttf')
    bold_path = os.path.join(fonts_dir, 'DejaVuSans-Bold.ttf')
    if os.path.exists(regular_path) and os.path.exists(bold_path):
        if 'DejaVuSans' not in pdfmetrics.getRegisteredFontNames():
            pdfmetrics.registerFont(TTFont('DejaVuSans', regular_path))
        if 'DejaVuSans-Bold' not in pdfmetrics.getRegisteredFontNames():
            pdfmetrics.registerFont(TTFont('DejaVuSans-Bold', bold_path))
            pdfmetrics.registerFontFamily(
                'DejaVuSans',
                normal='DejaVuSans',
                bold='DejaVuSans-Bold',
                italic='DejaVuSans',
                boldItalic='DejaVuSans-Bold',
            )
        return 'DejaVuSans', 'DejaVuSans-Bold'
    return 'Helvetica', 'Helvetica-Bold'


PDF_FONT_REGULAR, PDF_FONT_BOLD = _register_pdf_fonts()
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from hubModels.models import CustomLabel, HubUser, Wallet
from hubModels.serializers import TransactionSerializer
from .utils import custom_user_error_response



def sanitize_csv_cell(value):
    """
    Prevents CSV Formula Injection (Excel Macro / Command Injection).
    If a string starts with =, +, -, @, tab, or carriage return,
    prefix it with a single quote (').
    """
    if value is None:
        return ""
    val_str = str(value)
    if val_str and val_str[0] in ('=', '+', '-', '@', '\t', '\r'):
        return "'" + val_str
    return val_str


def _parse_report_filters(request, wallet: Wallet, user: HubUser, *, default_to_cycle: bool = True):
    start_date_str = request.query_params.get('start_date')
    end_date_str = request.query_params.get('end_date')
    tx_type = request.query_params.get('type')
    label_id_param = request.query_params.get('label_id') or request.query_params.get('label')

    start_date = end_date = None
    if not start_date_str and not end_date_str:
        if default_to_cycle:
            start_date, end_date = current_cycle(user.monthly_cycle_start_day, timezone.localdate())
    elif bool(start_date_str) != bool(end_date_str):
        return None, custom_user_error_response(
            "Both start_date and end_date are required when specifying a date range.", 400
        )
    else:
        try:
            start_date = date.fromisoformat(start_date_str)
            end_date = date.fromisoformat(end_date_str)
        except ValueError:
            return None, custom_user_error_response("Dates must use YYYY-MM-DD format.", 400)
        if start_date > end_date:
            return None, custom_user_error_response("start_date must not be after end_date.", 400)

    label_id = None
    if label_id_param:
        try:
            label_id = int(label_id_param)
        except (ValueError, TypeError):
            return None, custom_user_error_response("Invalid label_id.", 400)
        if not CustomLabel.objects.filter(pk=label_id, wallet=wallet).exists():
            return None, custom_user_error_response("Category was not found in your wallet.", 404)

    normalized_type = tx_type.upper() if tx_type and tx_type.upper() in ('EXPENSE', 'EARNING') else None
    return (start_date, end_date, normalized_type, label_id), None


class ReportSummaryAPIView(APIView):
    permission_classes = (IsAuthenticated,)

    def get(self, request):
        user: HubUser = request.user
        wallet: Wallet = request_wallet(request)
        if not wallet:
            return custom_user_error_response("Wallet was not found.", 404)

        wallet_id_param = request.query_params.get('wallet_id') or request.query_params.get('wallet')

        # Wallet validation if provided
        if wallet_id_param:
            try:
                wallet_id = int(wallet_id_param)
                if wallet.id != wallet_id:
                    return custom_user_error_response("You do not have access to this wallet.", 403)
            except (ValueError, TypeError):
                return custom_user_error_response("Invalid wallet_id.", 400)

        filters, err = _parse_report_filters(request, wallet, user, default_to_cycle=True)
        if err:
            return err
        start_date, end_date, _, label_id = filters

        days_count = (end_date - start_date).days + 1

        # Current period base queryset
        tx_base = wallet.transactions.filter(is_transfer=False, date__range=[start_date, end_date])

        # Income & Expense Totals
        income_qs = tx_base.filter(type='EARNING')
        expense_qs = tx_base.filter(type='EXPENSE')

        if label_id:
            income_qs = income_qs.filter(label_id=label_id)
            expense_qs = expense_qs.filter(label_id=label_id)

        total_income = income_qs.aggregate(total=Sum('value'))['total'] or Decimal('0.00')
        total_expense = expense_qs.aggregate(total=Sum('value'))['total'] or Decimal('0.00')
        net_cash_flow = total_income - total_expense

        avg_daily_spending = round(total_expense / Decimal(days_count), 2) if days_count > 0 else Decimal('0.00')

        # Previous equivalent period calculation
        prev_end = start_date - timedelta(days=1)
        prev_start = prev_end - timedelta(days=days_count - 1)
        period_year, period_month = cycle_month(start_date, user.monthly_cycle_start_day)
        if (start_date, end_date) == cycle_bounds(period_year, period_month, user.monthly_cycle_start_day):
            prev_start = start_date - relativedelta(months=1)

        prev_base = wallet.transactions.filter(is_transfer=False, date__range=[prev_start, prev_end])
        prev_income_qs = prev_base.filter(type='EARNING')
        prev_expense_qs = prev_base.filter(type='EXPENSE')

        if label_id:
            prev_income_qs = prev_income_qs.filter(label_id=label_id)
            prev_expense_qs = prev_expense_qs.filter(label_id=label_id)

        prev_income = prev_income_qs.aggregate(total=Sum('value'))['total'] or Decimal('0.00')
        prev_expense = prev_expense_qs.aggregate(total=Sum('value'))['total'] or Decimal('0.00')
        prev_net = prev_income - prev_expense

        # Percentage comparison calculations
        def calc_pct_change(current, previous):
            if previous > 0:
                return round(float((current - previous) / previous * 100), 2)
            if previous == 0 and current > 0:
                return 100.0
            return 0.0

        def calc_net_pct_change(current, previous):
            if previous != 0:
                return round(float((current - previous) / abs(previous) * 100), 2)
            if previous == 0 and current != 0:
                return 100.0 if current > 0 else -100.0
            return 0.0

        income_change_pct = calc_pct_change(total_income, prev_income)
        expense_change_pct = calc_pct_change(total_expense, prev_expense)
        net_change_pct = calc_net_pct_change(net_cash_flow, prev_net)

        # Category spending breakdown (for expenses)
        # Groups expenses in the current period by label (matching any active label_id filter)
        breakdown_qs = tx_base.filter(type='EXPENSE')
        if label_id:
            breakdown_qs = breakdown_qs.filter(label_id=label_id)
        labeled_breakdown = list(
            breakdown_qs.filter(label__isnull=False)
            .values('label_id', 'label__name', 'label__color')
            .annotate(total=Sum('value'), count=Count('id'))
            .order_by('-total')
        )

        unlabeled_expense = breakdown_qs.filter(label__isnull=True).aggregate(
            total=Sum('value'), count=Count('id')
        )
        if unlabeled_expense['total'] and unlabeled_expense['total'] > 0:
            labeled_breakdown.append({
                'label_id': None,
                'label__name': 'Chưa phân loại',
                'label__color': '#6c757d',
                'total': unlabeled_expense['total'],
                'count': unlabeled_expense['count'],
            })

        category_breakdown = []
        for item in labeled_breakdown:
            amount = item['total']
            pct = round(float(amount / total_expense * 100), 2) if total_expense > 0 else 0.0
            category_breakdown.append({
                'label_id': item['label_id'],
                'label_name': item['label__name'],
                'label_color': item['label__color'] or '#00863A',
                'total': f"{amount:.2f}",
                'percentage': pct,
                'transaction_count': item['count'],
            })

        # Categories with largest spending increases
        # Compare current category expenses vs previous period expenses
        prev_expenses_by_label = dict(
            prev_base.filter(type='EXPENSE', label__isnull=False)
            .values('label_id')
            .annotate(total=Sum('value'))
            .values_list('label_id', 'total')
        )
        prev_unlabeled_val = prev_base.filter(type='EXPENSE', label__isnull=True).aggregate(total=Sum('value'))['total'] or Decimal('0.00')

        spending_increases = []
        for item in category_breakdown:
            l_id = item['label_id']
            curr_val = Decimal(item['total'])
            prev_val = prev_expenses_by_label.get(l_id, Decimal('0.00')) if l_id is not None else prev_unlabeled_val
            diff = curr_val - prev_val
            if diff > 0:
                pct_inc = round(float(diff / prev_val * 100), 1) if prev_val > 0 else 100.0
                spending_increases.append({
                    'label_id': l_id,
                    'label_name': item['label_name'],
                    'label_color': item['label_color'],
                    'current_spent': f"{curr_val:.2f}",
                    'previous_spent': f"{prev_val:.2f}",
                    'increase_amount': f"{diff:.2f}",
                    'increase_percentage': pct_inc,
                })
        spending_increases.sort(key=lambda x: Decimal(x['increase_amount']), reverse=True)

        # Monthly Trends (last 6 months up to end_date)
        trend_start = start_date - relativedelta(months=5)
        trend_year, trend_month = cycle_month(trend_start, user.monthly_cycle_start_day)
        trend_start = cycle_bounds(trend_year, trend_month, user.monthly_cycle_start_day)[0]

        trend_txs = wallet.transactions.filter(is_transfer=False, date__gte=trend_start, date__lte=end_date)
        
        # Build month by month sequence
        monthly_trends = []
        cur_year, cur_month = trend_start.year, trend_start.month
        end_cycle = cycle_month(end_date, user.monthly_cycle_start_day)
        while (cur_year, cur_month) <= end_cycle:
            m_income = trend_txs.filter(date__range=cycle_bounds(cur_year, cur_month, user.monthly_cycle_start_day), type='EARNING').aggregate(total=Sum('value'))['total'] or Decimal('0.00')
            m_expense = trend_txs.filter(date__range=cycle_bounds(cur_year, cur_month, user.monthly_cycle_start_day), type='EXPENSE').aggregate(total=Sum('value'))['total'] or Decimal('0.00')
            monthly_trends.append({
                'month': cur_month,
                'year': cur_year,
                'label': f"{cur_month:02d}/{cur_year}",
                'income': f"{m_income:.2f}",
                'expense': f"{m_expense:.2f}",
                'net': f"{(m_income - m_expense):.2f}",
            })
            if cur_month == 12:
                cur_year += 1
                cur_month = 1
            else:
                cur_month += 1

        return Response({
            'period': {
                'start_date': start_date.isoformat(),
                'end_date': end_date.isoformat(),
                'days_count': days_count,
            },
            'summary': {
                'total_income': f"{total_income:.2f}",
                'total_expense': f"{total_expense:.2f}",
                'net_cash_flow': f"{net_cash_flow:.2f}",
                'average_daily_spending': f"{avg_daily_spending:.2f}",
            },
            'comparison': {
                'previous_period': {
                    'start_date': prev_start.isoformat(),
                    'end_date': prev_end.isoformat(),
                    'total_income': f"{prev_income:.2f}",
                    'total_expense': f"{prev_expense:.2f}",
                    'net_cash_flow': f"{prev_net:.2f}",
                },
                'income_change_percentage': income_change_pct,
                'expense_change_percentage': expense_change_pct,
                'net_cash_flow_change_percentage': net_change_pct,
            },
            'category_breakdown': category_breakdown,
            'largest_spending_increases': spending_increases[:5],
            'monthly_trends': monthly_trends,
        })


class ReportTransactionsAPIView(APIView):
    permission_classes = (IsAuthenticated,)

    def get(self, request):
        user: HubUser = request.user
        wallet: Wallet = request_wallet(request)
        if not wallet:
            return custom_user_error_response("Wallet was not found.", 404)

        filters, err = _parse_report_filters(request, wallet, user, default_to_cycle=False)
        if err:
            return err
        start_date, end_date, tx_type, label_id = filters
        search = request.query_params.get('search') or request.query_params.get('q')

        tx_qs = wallet.transactions.filter(is_transfer=False)

        if start_date and end_date:
            tx_qs = tx_qs.filter(date__range=[start_date, end_date])
        if tx_type:
            tx_qs = tx_qs.filter(type=tx_type)
        if label_id:
            tx_qs = tx_qs.filter(label_id=label_id)

        if search and search.strip():
            term = search.strip()
            tx_qs = tx_qs.filter(Q(title__icontains=term) | Q(label__name__icontains=term))

        tx_qs = tx_qs.select_related('label').order_by('-date', '-id')
        serializer = TransactionSerializer(tx_qs, many=True)
        return Response(serializer.data)


class ReportExportCSVAPIView(APIView):
    permission_classes = (IsAuthenticated,)

    def get(self, request):
        user: HubUser = request.user
        wallet: Wallet = request_wallet(request)
        if not wallet:
            return custom_user_error_response("Wallet was not found.", 404)

        filters, err = _parse_report_filters(request, wallet, user, default_to_cycle=True)
        if err:
            return err
        start_date, end_date, tx_type, label_id = filters

        tx_qs = wallet.transactions.filter(is_transfer=False, date__range=[start_date, end_date])

        if tx_type:
            tx_qs = tx_qs.filter(type=tx_type)

        if label_id:
            tx_qs = tx_qs.filter(label_id=label_id)

        tx_qs = tx_qs.select_related('label').order_by('-date', '-id')

        # Compute summary from the same filtered queryset as the exported rows
        total_income = tx_qs.filter(type='EARNING').aggregate(total=Sum('value'))['total'] or Decimal('0.00')
        total_expense = tx_qs.filter(type='EXPENSE').aggregate(total=Sum('value'))['total'] or Decimal('0.00')
        net_flow = total_income - total_expense

        # Build CSV buffer with UTF-8 BOM (\ufeff) and sep=, directive for Excel compatibility
        output = StringIO()
        output.write('\ufeff')  # UTF-8 BOM
        output.write('sep=,\r\n')  # Tell Excel to split by comma
        writer = csv.writer(output, quoting=csv.QUOTE_MINIMAL)

        # Report Header metadata
        writer.writerow(["BÁO CÁO TÀI CHÍNH MONEYMANAGER"])
        writer.writerow([f"Kỳ báo cáo: {start_date.strftime('%d/%m/%Y')} đến {end_date.strftime('%d/%m/%Y')}"])
        writer.writerow([f"Ngày xuất báo cáo: {timezone.localtime().strftime('%d/%m/%Y %H:%M:%S')}"])
        writer.writerow([f"Người dùng: {sanitize_csv_cell(user.first_name + ' ' + user.last_name)} ({sanitize_csv_cell(user.email)})"])
        writer.writerow([f"Tổng thu nhập: {total_income:,.0f} đ".replace(',', '.')])
        writer.writerow([f"Tổng chi tiêu: {total_expense:,.0f} đ".replace(',', '.')])
        writer.writerow([f"Dòng tiền ròng: {net_flow:,.0f} đ".replace(',', '.')])
        writer.writerow([])

        # Table Column Headers
        writer.writerow([
            "Mã GD",
            "Ngày",
            "Tiêu đề",
            "Loại",
            "Danh mục",
            "Số tiền (VND)",
            "Định kỳ",
            "Nhập từ hoá đơn",
        ])

        # Rows
        for tx in tx_qs:
            type_display = "Khoản thu" if tx.type == "EARNING" else "Khoản chi"
            label_name = tx.label.name if tx.label else "Chưa phân loại"
            formatted_val = f"{tx.value:,.0f}".replace(',', '.')
            writer.writerow([
                sanitize_csv_cell(tx.id),
                sanitize_csv_cell(tx.date.strftime('%d/%m/%Y')),
                sanitize_csv_cell(tx.title),
                sanitize_csv_cell(type_display),
                sanitize_csv_cell(label_name),
                sanitize_csv_cell(formatted_val),
                "Có" if tx.recurrent else "Không",
                "Có" if tx.imported else "Không",
            ])

        csv_content = output.getvalue()
        output.close()

        filename = f"bao_cao_tai_chinh_{start_date.isoformat()}_{end_date.isoformat()}.csv"
        response = HttpResponse(csv_content, content_type='text/csv; charset=utf-8-sig')
        response['Content-Disposition'] = f'attachment; filename="{filename}"'
        return response


class ReportExportExcelAPIView(APIView):
    permission_classes = (IsAuthenticated,)

    def get(self, request):
        user: HubUser = request.user
        wallet: Wallet = request_wallet(request)
        if not wallet:
            return custom_user_error_response("Wallet was not found.", 404)

        filters, err = _parse_report_filters(request, wallet, user, default_to_cycle=True)
        if err:
            return err
        start_date, end_date, tx_type, label_id = filters

        tx_qs = wallet.transactions.filter(is_transfer=False, date__range=[start_date, end_date])

        if tx_type:
            tx_qs = tx_qs.filter(type=tx_type)

        if label_id:
            tx_qs = tx_qs.filter(label_id=label_id)

        tx_qs = tx_qs.select_related('label').order_by('-date', '-id')

        # Summary figures match the filtered rows in the sheet
        total_income = tx_qs.filter(type='EARNING').aggregate(total=Sum('value'))['total'] or Decimal('0.00')
        total_expense = tx_qs.filter(type='EXPENSE').aggregate(total=Sum('value'))['total'] or Decimal('0.00')
        net_flow = total_income - total_expense

        tx_list = list(tx_qs)
        tx_count = len(tx_list)
        days_count = max(1, (end_date - start_date).days + 1)

        # MoneyManager forest-green brand palette
        primary_hex = "255941"
        deep_hex = "1B4532"
        sage_hex = "ECF1E7"
        canvas_hex = "F7F8F4"
        border_hex = "D9DFD3"
        text_dark = "222A25"
        text_muted = "546055"
        income_hex = "216342"
        income_tint = "E8F3EC"
        expense_hex = "A03239"
        expense_tint = "FBEAEA"
        warning_hex = "754811"
        warning_tint = "FBF4E4"

        font_family = "Arial"
        thin_line = Side(style='thin', color=border_hex)
        med_primary = Side(style='medium', color=primary_hex)
        double_primary = Side(style='double', color=primary_hex)

        cell_border = Border(left=thin_line, right=thin_line, top=thin_line, bottom=thin_line)
        row_border = Border(bottom=thin_line)
        card_border = Border(left=thin_line, right=thin_line, top=thin_line, bottom=med_primary)
        total_border = Border(top=Side(style='thin', color=primary_hex), bottom=double_primary, left=thin_line, right=thin_line)

        def setup_print(sheet, landscape=True, title_rows=None):
            sheet.page_setup.orientation = sheet.ORIENTATION_LANDSCAPE if landscape else sheet.ORIENTATION_PORTRAIT
            sheet.page_setup.paperSize = sheet.PAPERSIZE_A4
            sheet.sheet_properties.pageSetUpPr.fitToPage = True
            sheet.page_setup.fitToWidth = 1
            sheet.page_setup.fitToHeight = 0
            sheet.page_margins = PageMargins(left=0.4, right=0.4, top=0.5, bottom=0.55, header=0.25, footer=0.3)
            sheet.print_options.horizontalCentered = True
            sheet.oddFooter.left.text = "MoneyManager · Báo cáo tài chính cá nhân"
            sheet.oddFooter.right.text = "Trang &P / &N"
            if title_rows:
                sheet.print_title_rows = title_rows

        def style_merged_box(sheet, min_col, max_col, row_start, row_end, fill, border):
            for r in range(row_start, row_end + 1):
                for c in range(min_col, max_col + 1):
                    cell = sheet.cell(row=r, column=c)
                    cell.fill = fill
                    cell.border = Border(
                        left=border.left if c == min_col else None,
                        right=border.right if c == max_col else None,
                        top=border.top if r == row_start else None,
                        bottom=border.bottom if r == row_end else None,
                    )

        # Helper: inject cached <v> values into formula cells so Quick Look / Preview / Numbers
        # display exact totals before Excel recalculates, while preserving live formulas.
        def inject_formula_cache(xlsx_bytes: bytes, sheet_caches: dict) -> bytes:
            import zipfile
            import xml.etree.ElementTree as ET
            ns = "http://schemas.openxmlformats.org/spreadsheetml/2006/main"
            ET.register_namespace("", ns)
            ET.register_namespace("r", "http://schemas.openxmlformats.org/officeDocument/2006/relationships")
            in_buf = BytesIO(xlsx_bytes)
            out_buf = BytesIO()
            with zipfile.ZipFile(in_buf, "r") as zin, zipfile.ZipFile(out_buf, "w", zipfile.ZIP_DEFLATED) as zout:
                for item in zin.infolist():
                    data = zin.read(item.filename)
                    cell_map = sheet_caches.get(item.filename)
                    if cell_map:
                        root = ET.fromstring(data)
                        for c_el in root.findall(f".//{{{ns}}}c"):
                            ref = c_el.attrib.get("r")
                            if ref in cell_map:
                                f_el = c_el.find(f"{{{ns}}}f")
                                if f_el is not None:
                                    c_el.attrib.pop("t", None)
                                    v_el = c_el.find(f"{{{ns}}}v")
                                    if v_el is None:
                                        v_el = ET.SubElement(c_el, f"{{{ns}}}v")
                                    v_el.text = str(cell_map[ref])
                        data = ET.tostring(root, encoding="utf-8", xml_declaration=True)
                    zout.writestr(item, data)
            return out_buf.getvalue()

        wb = openpyxl.Workbook()
        wb.properties.title = f"Báo cáo tài chính MoneyManager ({start_date.isoformat()} - {end_date.isoformat()})"
        wb.properties.creator = "MoneyManager"
        wb.properties.subject = f"Ví: {wallet.name}"

        # ══════════════════════════════════════════════════════════════════════
        # SHEET 1 (ACTIVE): BÁO CÁO TÀI CHÍNH (SỔ GIAO DỊCH CHI TIẾT)
        # ══════════════════════════════════════════════════════════════════════
        ws = wb.active
        ws.title = "Báo cáo tài chính"
        ws.sheet_properties.tabColor = primary_hex
        ws.views.sheetView[0].showGridLines = False

        # Outer padding row 1
        ws.row_dimensions[1].height = 8

        # Row 2: Brand Title Banner (A2:H2 kept for compatibility)
        ws.merge_cells('A2:H2')
        title_cell = ws['A2']
        title_cell.value = "BÁO CÁO TÀI CHÍNH MONEYMANAGER"
        title_cell.font = Font(name=font_family, size=15, bold=True, color="FFFFFF")
        title_cell.fill = PatternFill(start_color=primary_hex, end_color=primary_hex, fill_type="solid")
        title_cell.alignment = Alignment(horizontal="center", vertical="center")
        ws.row_dimensions[2].height = 42

        # Row 3: Metadata bar
        ws.merge_cells('A3:H3')
        owner_label = sanitize_csv_cell(f"{user.first_name} {user.last_name}".strip() or user.email)
        meta_cell = ws['A3']
        meta_cell.value = (
            f"Ví: {sanitize_csv_cell(wallet.name)}   |   "
            f"Kỳ: {start_date.strftime('%d/%m/%Y')} – {end_date.strftime('%d/%m/%Y')} ({days_count} ngày)   |   "
            f"Người dùng: {owner_label} ({sanitize_csv_cell(user.email)})   |   "
            f"Xuất lúc: {timezone.localtime().strftime('%d/%m/%Y %H:%M')}"
        )
        meta_cell.font = Font(name=font_family, size=9, color=text_muted)
        meta_cell.fill = PatternFill(start_color=sage_hex, end_color=sage_hex, fill_type="solid")
        meta_cell.alignment = Alignment(horizontal="center", vertical="center")
        ws.row_dimensions[3].height = 22
        style_merged_box(ws, 1, 8, 3, 3, PatternFill(start_color=sage_hex, end_color=sage_hex, fill_type="solid"),
                         Border(bottom=Side(style='thin', color=border_hex), left=thin_line, right=thin_line))

        # Rows 4–6: Live KPI Cards (references actual data rows 9..last_data_row)
        ws.row_dimensions[4].height = 18
        ws.row_dimensions[5].height = 28
        ws.row_dimensions[6].height = 14
        ws.row_dimensions[7].height = 10

        last_data_row = 8 + tx_count
        if tx_count > 0:
            income_formula = f'=SUMIF(D9:D{last_data_row},"Khoản thu",F9:F{last_data_row})'
            expense_formula = f'=SUMIF(D9:D{last_data_row},"Khoản chi",F9:F{last_data_row})'
            net_formula = '=A5-C5'
            savings_formula = '=IF(A5>0,(A5-C5)/A5,0)'
        else:
            income_formula = 0
            expense_formula = 0
            net_formula = 0
            savings_formula = 0

        kpi_cards = [
            (1, 2, "TỔNG THU NHẬP", income_formula, '#,##0" ₫"', income_hex, income_tint),
            (3, 4, "TỔNG CHI TIÊU", expense_formula, '#,##0" ₫"', expense_hex, expense_tint),
            (5, 6, "DÒNG TIỀN RÒNG", net_formula, '+#,##0" ₫";-#,##0" ₫";0" ₫"',
             income_hex if net_flow >= 0 else expense_hex, income_tint if net_flow >= 0 else expense_tint),
            (7, 8, f"TỶ LỆ TIẾT KIỆM ({tx_count} GD)", savings_formula, '0.0%', primary_hex, canvas_hex),
        ]
        for c_start, c_end, label, formula, num_fmt, val_color, bg_hex in kpi_cards:
            card_fill = PatternFill(start_color=bg_hex, end_color=bg_hex, fill_type="solid")
            ws.merge_cells(start_row=4, start_column=c_start, end_row=4, end_column=c_end)
            ws.merge_cells(start_row=5, start_column=c_start, end_row=5, end_column=c_end)
            lbl_cell = ws.cell(row=4, column=c_start, value=label)
            lbl_cell.font = Font(name=font_family, size=8.5, bold=True, color=text_muted)
            lbl_cell.alignment = Alignment(horizontal="center", vertical="bottom")

            val_cell = ws.cell(row=5, column=c_start, value=formula)
            val_cell.font = Font(name=font_family, size=13, bold=True, color=val_color)
            val_cell.alignment = Alignment(horizontal="center", vertical="center")
            val_cell.number_format = num_fmt
            style_merged_box(ws, c_start, c_end, 4, 5, card_fill, card_border)

        # Row 8: Table Headers (exact header names preserved for test compatibility)
        headers = [
            ("Mã GD", 8, Alignment(horizontal="center", vertical="center")),
            ("Ngày", 13, Alignment(horizontal="center", vertical="center")),
            ("Tiêu đề", 32, Alignment(horizontal="left", vertical="center", wrap_text=True)),
            ("Loại", 13, Alignment(horizontal="center", vertical="center")),
            ("Danh mục", 20, Alignment(horizontal="left", vertical="center", wrap_text=True)),
            ("Số tiền (VND)", 17, Alignment(horizontal="right", vertical="center")),
            ("Định kỳ", 10, Alignment(horizontal="center", vertical="center")),
            ("Nhập từ hoá đơn", 14, Alignment(horizontal="center", vertical="center", wrap_text=True)),
        ]

        ws.row_dimensions[8].height = 30
        header_fill = PatternFill(start_color=deep_hex, end_color=deep_hex, fill_type="solid")
        header_font = Font(name=font_family, size=10, bold=True, color="FFFFFF")
        header_border = Border(
            left=Side(style='thin', color=primary_hex),
            right=Side(style='thin', color=primary_hex),
            top=med_primary,
            bottom=med_primary,
        )

        col_widths = [w for _, w, _ in headers]
        for col_idx, (col_name, _, col_align) in enumerate(headers, start=1):
            cell = ws.cell(row=8, column=col_idx, value=col_name)
            cell.font = header_font
            cell.fill = header_fill
            cell.alignment = col_align
            cell.border = header_border

        # Data Rows (Row 9+)
        row_idx = 9
        zebra_fill = PatternFill(start_color=canvas_hex, end_color=canvas_hex, fill_type="solid")
        white_fill = PatternFill(start_color="FFFFFF", end_color="FFFFFF", fill_type="solid")
        income_fill = PatternFill(start_color=income_tint, end_color=income_tint, fill_type="solid")
        expense_fill = PatternFill(start_color=expense_tint, end_color=expense_tint, fill_type="solid")
        badge_fill = PatternFill(start_color=warning_tint, end_color=warning_tint, fill_type="solid")

        for tx in tx_list:
            fill = zebra_fill if row_idx % 2 == 0 else white_fill
            is_income = tx.type == "EARNING"
            type_display = "Khoản thu" if is_income else "Khoản chi"
            type_color = income_hex if is_income else expense_hex
            type_fill = income_fill if is_income else expense_fill
            safe_title = sanitize_csv_cell(tx.title)
            safe_label = sanitize_csv_cell(tx.label.name if tx.label else "Chưa phân loại")

            # Expand column widths softly within readable bounds and wrap long titles
            col_widths[2] = max(col_widths[2], min(48, len(safe_title) + 4))
            col_widths[4] = max(col_widths[4], min(28, len(safe_label) + 4))
            est_lines = max(1, (len(safe_title) // 36) + 1)
            ws.row_dimensions[row_idx].height = max(23, est_lines * 16 + 6)

            row_data = [
                (tx.id, Alignment(horizontal="center", vertical="center"),
                 Font(name=font_family, size=9.5, color=text_muted), fill, None),
                (tx.date, Alignment(horizontal="center", vertical="center"),
                 Font(name=font_family, size=9.5, color=text_dark), fill, 'dd/mm/yyyy'),
                (safe_title, Alignment(horizontal="left", vertical="center", wrap_text=True),
                 Font(name=font_family, size=10, color=text_dark), fill, None),
                (type_display, Alignment(horizontal="center", vertical="center"),
                 Font(name=font_family, size=9.5, bold=True, color=type_color), type_fill, None),
                (safe_label, Alignment(horizontal="left", vertical="center", wrap_text=True),
                 Font(name=font_family, size=9.5, color=text_dark), fill, None),
                (float(tx.value), Alignment(horizontal="right", vertical="center"),
                 Font(name=font_family, size=10, bold=True, color=type_color), fill, '#,##0'),
                ("Có" if tx.recurrent else "—", Alignment(horizontal="center", vertical="center"),
                 Font(name=font_family, size=9, bold=bool(tx.recurrent), color=warning_hex if tx.recurrent else "94A3B8"),
                 badge_fill if tx.recurrent else fill, None),
                ("Có" if tx.imported else "—", Alignment(horizontal="center", vertical="center"),
                 Font(name=font_family, size=9, bold=bool(tx.imported), color=primary_hex if tx.imported else "94A3B8"),
                 PatternFill(start_color=sage_hex, end_color=sage_hex, fill_type="solid") if tx.imported else fill, None),
            ]

            for col_idx, (val, align, font, c_fill, num_fmt) in enumerate(row_data, start=1):
                cell = ws.cell(row=row_idx, column=col_idx, value=val)
                cell.font = font
                cell.alignment = align
                cell.fill = c_fill
                cell.border = row_border
                if num_fmt:
                    cell.number_format = num_fmt

            row_idx += 1

        if tx_count == 0:
            ws.merge_cells('A9:H9')
            empty_cell = ws['A9']
            empty_cell.value = "Không có giao dịch nào trong kỳ báo cáo đã chọn."
            empty_cell.font = Font(name=font_family, size=10, italic=True, color=text_muted)
            empty_cell.alignment = Alignment(horizontal="center", vertical="center")
            ws.row_dimensions[9].height = 30
            style_merged_box(ws, 1, 8, 9, 9, white_fill, cell_border)
            row_idx = 10

        # Summary net cash flow row (Income minus Expense, never unsigned sum)
        ws.row_dimensions[row_idx].height = 28
        total_fill = PatternFill(start_color=sage_hex, end_color=sage_hex, fill_type="solid")
        ws.merge_cells(start_row=row_idx, start_column=1, end_row=row_idx, end_column=5)
        tot_label = ws.cell(row=row_idx, column=1, value=f"DÒNG TIỀN RÒNG - THU TRỪ CHI ({tx_count} giao dịch)")
        tot_label.font = Font(name=font_family, size=10, bold=True, color=deep_hex)
        tot_label.alignment = Alignment(horizontal="right", vertical="center")

        for col_idx in range(1, 9):
            c = ws.cell(row=row_idx, column=col_idx)
            c.fill = total_fill
            c.border = total_border

        tot_val = ws.cell(row=row_idx, column=6)
        if tx_count > 0:
            tot_val.value = f'=SUMIF(D9:D{last_data_row},"Khoản thu",F9:F{last_data_row})-SUMIF(D9:D{last_data_row},"Khoản chi",F9:F{last_data_row})'
        else:
            tot_val.value = 0
        tot_val.font = Font(name=font_family, size=10.5, bold=True, color=income_hex if net_flow >= 0 else expense_hex)
        tot_val.alignment = Alignment(horizontal="right", vertical="center")
        tot_val.number_format = '+#,##0" ₫";-#,##0" ₫";0" ₫"'

        for col_idx, width in enumerate(col_widths, start=1):
            ws.column_dimensions[get_column_letter(col_idx)].width = width

        if tx_count > 0:
            ws.auto_filter.ref = f"A8:H{last_data_row}"
        ws.freeze_panes = "A9"
        setup_print(ws, landscape=True, title_rows="8:8")

        # ══════════════════════════════════════════════════════════════════════
        # SHEET 2: TỔNG QUAN & BIỂU ĐỒ
        # ══════════════════════════════════════════════════════════════════════
        ws2 = wb.create_sheet(title="Tổng quan & Biểu đồ")
        ws2.sheet_properties.tabColor = "4F7B64"
        ws2.views.sheetView[0].showGridLines = False
        ws2.row_dimensions[1].height = 8

        ws2.merge_cells('A2:L2')
        t2 = ws2['A2']
        t2.value = f"TỔNG QUAN TÀI CHÍNH · {sanitize_csv_cell(wallet.name).upper()}"
        t2.font = Font(name=font_family, size=14, bold=True, color="FFFFFF")
        t2.fill = PatternFill(start_color=primary_hex, end_color=primary_hex, fill_type="solid")
        t2.alignment = Alignment(horizontal="center", vertical="center")
        ws2.row_dimensions[2].height = 38

        ws2.merge_cells('A3:L3')
        m2 = ws2['A3']
        m2.value = f"Kỳ báo cáo: {start_date.strftime('%d/%m/%Y')} – {end_date.strftime('%d/%m/%Y')} ({days_count} ngày)   |   Tổng số giao dịch: {tx_count}"
        m2.font = Font(name=font_family, size=9.5, color=text_muted)
        m2.alignment = Alignment(horizontal="center", vertical="center")
        ws2.row_dimensions[3].height = 20
        style_merged_box(ws2, 1, 12, 3, 3, PatternFill(start_color=sage_hex, end_color=sage_hex, fill_type="solid"),
                         Border(bottom=Side(style='thin', color=border_hex), left=thin_line, right=thin_line))

        ws2.row_dimensions[4].height = 12

        # Compact Income vs Expense table (A5:B7) feeding Chart 1
        ws2['A5'] = "Chỉ tiêu dòng tiền"
        ws2['B5'] = "Số tiền (VND)"
        for col in ('A', 'B'):
            c = ws2[f'{col}5']
            c.font = Font(name=font_family, size=10, bold=True, color="FFFFFF")
            c.fill = header_fill
            c.alignment = Alignment(horizontal="center" if col == 'B' else "left", vertical="center")
            c.border = header_border
        ws2.row_dimensions[5].height = 26

        summary_rows = [
            ("Tổng thu nhập", "='Báo cáo tài chính'!A5", income_hex, income_tint),
            ("Tổng chi tiêu", "='Báo cáo tài chính'!C5", expense_hex, expense_tint),
            ("Dòng tiền ròng", "='Báo cáo tài chính'!E5", income_hex if net_flow >= 0 else expense_hex, sage_hex),
            ("Chi TB / ngày", f"='Báo cáo tài chính'!C5/{days_count}", text_dark, canvas_hex),
        ]
        for idx, (lbl, formula, color_hex, bg_hex) in enumerate(summary_rows, start=6):
            ws2.row_dimensions[idx].height = 24
            cl = ws2.cell(row=idx, column=1, value=lbl)
            cl.font = Font(name=font_family, size=10, bold=(idx == 8), color=text_dark)
            cl.fill = PatternFill(start_color=bg_hex, end_color=bg_hex, fill_type="solid")
            cl.alignment = Alignment(horizontal="left", vertical="center")
            cl.border = cell_border

            cv = ws2.cell(row=idx, column=2, value=formula)
            cv.font = Font(name=font_family, size=10, bold=True, color=color_hex)
            cv.fill = PatternFill(start_color=bg_hex, end_color=bg_hex, fill_type="solid")
            cv.alignment = Alignment(horizontal="right", vertical="center")
            cv.number_format = '#,##0" ₫"'
            cv.border = cell_border

        # Category Breakdown Table (A11+)
        ws2.row_dimensions[10].height = 14
        ws2.merge_cells('A11:D11')
        sec_title = ws2['A11']
        sec_title.value = "Cơ cấu chi tiêu theo danh mục"
        sec_title.font = Font(name=font_family, size=11, bold=True, color=deep_hex)
        sec_title.alignment = Alignment(horizontal="left", vertical="center")
        ws2.row_dimensions[11].height = 24

        cat_headers = [
            ("Danh mục", Alignment(horizontal="left", vertical="center")),
            ("Số GD", Alignment(horizontal="center", vertical="center")),
            ("Tổng chi (VND)", Alignment(horizontal="right", vertical="center")),
            ("Tỷ lệ (%)", Alignment(horizontal="right", vertical="center")),
        ]
        ws2.row_dimensions[12].height = 26
        for c_idx, (h_text, h_align) in enumerate(cat_headers, start=1):
            hc = ws2.cell(row=12, column=c_idx, value=h_text)
            hc.font = Font(name=font_family, size=10, bold=True, color="FFFFFF")
            hc.fill = header_fill
            hc.alignment = h_align
            hc.border = header_border

        expense_by_cat = {}
        for tx in tx_list:
            if tx.type != "EXPENSE":
                continue
            cname = sanitize_csv_cell(tx.label.name if tx.label else "Chưa phân loại")
            prev_amt, prev_cnt = expense_by_cat.get(cname, (Decimal('0.00'), 0))
            expense_by_cat[cname] = (prev_amt + tx.value, prev_cnt + 1)

        sorted_cats = sorted(expense_by_cat.items(), key=lambda kv: kv[1][0], reverse=True)
        cat_row = 13
        if sorted_cats:
            cat_end_row = 12 + len(sorted_cats)
            for idx_c, (cname, (amt, cnt)) in enumerate(sorted_cats):
                r_fill = zebra_fill if idx_c % 2 == 1 else white_fill
                ws2.row_dimensions[cat_row].height = 22

                c1 = ws2.cell(row=cat_row, column=1, value=cname)
                c1.font = Font(name=font_family, size=9.5, color=text_dark)
                c1.alignment = Alignment(horizontal="left", vertical="center")
                c2 = ws2.cell(row=cat_row, column=2, value=cnt)
                c2.font = Font(name=font_family, size=9.5, color=text_muted)
                c2.alignment = Alignment(horizontal="center", vertical="center")
                c3 = ws2.cell(row=cat_row, column=3, value=float(amt))
                c3.font = Font(name=font_family, size=9.5, bold=True, color=expense_hex)
                c3.alignment = Alignment(horizontal="right", vertical="center")
                c3.number_format = '#,##0'
                c4 = ws2.cell(row=cat_row, column=4, value=f'=IF($C${cat_end_row+1}>0,C{cat_row}/$C${cat_end_row+1},0)')
                c4.font = Font(name=font_family, size=9.5, color=text_dark)
                c4.alignment = Alignment(horizontal="right", vertical="center")
                c4.number_format = '0.0%'
                for cell in (c1, c2, c3, c4):
                    cell.fill = r_fill
                    cell.border = row_border
                cat_row += 1

            # Category Total Row
            ws2.row_dimensions[cat_row].height = 24
            t_c1 = ws2.cell(row=cat_row, column=1, value="Tổng chi tiêu")
            t_c1.alignment = Alignment(horizontal="left", vertical="center")
            t_c2 = ws2.cell(row=cat_row, column=2, value=f'=SUM(B13:B{cat_end_row})')
            t_c2.alignment = Alignment(horizontal="center", vertical="center")
            t_c3 = ws2.cell(row=cat_row, column=3, value=f'=SUM(C13:C{cat_end_row})')
            t_c3.alignment = Alignment(horizontal="right", vertical="center")
            t_c3.number_format = '#,##0" ₫"'
            t_c4 = ws2.cell(row=cat_row, column=4, value=f'=SUM(D13:D{cat_end_row})')
            t_c4.alignment = Alignment(horizontal="right", vertical="center")
            t_c4.number_format = '0.0%'
            for tc in (t_c1, t_c2, t_c3, t_c4):
                tc.font = Font(name=font_family, size=10, bold=True, color=deep_hex)
                tc.fill = total_fill
                tc.border = total_border
        else:
            ws2.merge_cells('A13:D13')
            ec = ws2['A13']
            ec.value = "Chưa có khoản chi nào trong kỳ báo cáo."
            ec.font = Font(name=font_family, size=9.5, italic=True, color=text_muted)
            ec.alignment = Alignment(horizontal="center", vertical="center")
            ws2.row_dimensions[13].height = 26
            style_merged_box(ws2, 1, 4, 13, 13, white_fill, cell_border)

        # Chart 1: Income vs Expense vertical bar chart (anchored at F5)
        ie_chart = BarChart()
        ie_chart.type = "col"
        ie_chart.title = "So sánh Thu nhập và Chi tiêu"
        ie_chart.style = 2
        ie_chart.y_axis.title = "VND"
        ie_chart.y_axis.numFmt = '#,##0'
        ie_chart.y_axis.majorGridlines = openpyxl.chart.axis.ChartLines()
        ie_chart.legend = None
        ie_data = Reference(ws2, min_col=2, min_row=5, max_row=7)
        ie_cats = Reference(ws2, min_col=1, min_row=6, max_row=7)
        ie_chart.add_data(ie_data, titles_from_data=True)
        ie_chart.set_categories(ie_cats)
        ie_series = ie_chart.series[0]
        dp_inc = DataPoint(idx=0)
        dp_inc.graphicalProperties.solidFill = income_hex
        dp_exp = DataPoint(idx=1)
        dp_exp.graphicalProperties.solidFill = expense_hex
        ie_series.data_points = [dp_inc, dp_exp]
        ie_chart.dataLabels = DataLabelList()
        ie_chart.dataLabels.showVal = True
        ie_chart.dataLabels.numFmt = '#,##0'
        ie_chart.width = 16
        ie_chart.height = 8.5
        ws2.add_chart(ie_chart, "F5")

        # Chart 2: Category Expense horizontal bar chart (anchored at F19)
        if sorted_cats:
            cat_chart = BarChart()
            cat_chart.type = "bar"
            cat_chart.title = "Chi tiêu theo danh mục (Top 10)"
            cat_chart.style = 2
            cat_chart.legend = None
            max_chart_row = 12 + min(len(sorted_cats), 10)
            c_data = Reference(ws2, min_col=3, min_row=12, max_row=max_chart_row)
            c_cats = Reference(ws2, min_col=1, min_row=13, max_row=max_chart_row)
            cat_chart.add_data(c_data, titles_from_data=True)
            cat_chart.set_categories(c_cats)
            cat_chart.series[0].graphicalProperties.solidFill = primary_hex
            cat_chart.x_axis.numFmt = '#,##0'
            cat_chart.dataLabels = DataLabelList()
            cat_chart.dataLabels.showVal = True
            cat_chart.dataLabels.numFmt = '#,##0'
            cat_chart.width = 16
            cat_chart.height = max(8.5, min(14, 1.3 * min(len(sorted_cats), 10) + 3))
            ws2.add_chart(cat_chart, "F19")

        # Column widths on Summary sheet
        summary_widths = {
            'A': max(26, max((len(k) for k, _ in sorted_cats), default=18) + 4),
            'B': 18, 'C': 18, 'D': 12, 'E': 3,
            'F': 12, 'G': 12, 'H': 12, 'I': 12, 'J': 12, 'K': 12, 'L': 12,
        }
        for col_letter, width in summary_widths.items():
            ws2.column_dimensions[col_letter].width = width
        setup_print(ws2, landscape=True)

        buf = BytesIO()
        wb.save(buf)
        savings_rate = float(net_flow / total_income) if total_income > 0 else 0.0
        avg_daily = float(total_expense / Decimal(days_count))
        s1_cache = {
            'A5': float(total_income),
            'C5': float(total_expense),
            'E5': float(net_flow),
            'G5': savings_rate,
            f'F{row_idx}': float(net_flow),
        }
        s2_cache = {
            'B6': float(total_income),
            'B7': float(total_expense),
            'B8': float(net_flow),
            'B9': avg_daily,
        }
        if sorted_cats:
            total_cat_exp = sum((amt for _, (amt, _) in sorted_cats), Decimal('0.00'))
            total_cat_cnt = sum((cnt for _, (_, cnt) in sorted_cats), 0)
            cat_end_row = 12 + len(sorted_cats)
            for idx_c, (_, (amt, _)) in enumerate(sorted_cats, start=13):
                s2_cache[f'D{idx_c}'] = float(amt / total_cat_exp) if total_cat_exp > 0 else 0.0
            s2_cache[f'B{cat_end_row + 1}'] = total_cat_cnt
            s2_cache[f'C{cat_end_row + 1}'] = float(total_cat_exp)
            s2_cache[f'D{cat_end_row + 1}'] = 1.0 if total_cat_exp > 0 else 0.0

        final_bytes = inject_formula_cache(buf.getvalue(), {
            'xl/worksheets/sheet1.xml': s1_cache,
            'xl/worksheets/sheet2.xml': s2_cache,
        })

        filename = f"bao_cao_tai_chinh_{start_date.isoformat()}_{end_date.isoformat()}.xlsx"
        response = HttpResponse(
            final_bytes,
            content_type='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
        )
        response['Content-Disposition'] = f'attachment; filename="{filename}"'
        return response


class NumberedCanvas(canvas.Canvas):
    """Canvas hai lượt để đánh số trang dạng 'Trang X / Y'."""
    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        self._saved_page_states = []

    def showPage(self):
        self._saved_page_states.append(dict(self.__dict__))
        self._startPage()

    def save(self):
        num_pages = len(self._saved_page_states)
        for state in self._saved_page_states:
            self.__dict__.update(state)
            self.draw_page_number(num_pages)
            canvas.Canvas.showPage(self)
        canvas.Canvas.save(self)

    def draw_page_number(self, page_count):
        self.saveState()
        self.setFont(PDF_FONT_REGULAR, 9)
        self.setFillColor(colors.HexColor("#64748B"))
        # Header line
        self.setStrokeColor(colors.HexColor("#CBD5E1"))
        self.setLineWidth(0.5)
        self.line(40, 810, 555, 810)
        self.drawString(40, 815, "MoneyManager - Báo cáo tài chính chuẩn hóa")

        # Footer line & page number
        self.line(40, 45, 555, 45)
        page_text = f"Trang {self._pageNumber} / {page_count}"
        self.drawRightString(555, 32, page_text)
        self.drawString(40, 32, f"Hệ thống Quản lý Tài chính Cá nhân | Xuất lúc: {timezone.localtime().strftime('%d/%m/%Y %H:%M')}")
        self.restoreState()


class ReportExportPDFAPIView(APIView):
    permission_classes = (IsAuthenticated,)

    def get(self, request):
        user: HubUser = request.user
        wallet: Wallet = request_wallet(request)
        if not wallet:
            return custom_user_error_response("Wallet was not found.", 404)

        filters, err = _parse_report_filters(request, wallet, user, default_to_cycle=True)
        if err:
            return err
        start_date, end_date, tx_type, label_id = filters

        tx_qs = wallet.transactions.filter(is_transfer=False, date__range=[start_date, end_date])
        if tx_type:
            tx_qs = tx_qs.filter(type=tx_type)
        if label_id:
            tx_qs = tx_qs.filter(label_id=label_id)

        tx_qs = tx_qs.select_related('label').order_by('-date', '-id')

        # KPI aggregations match active filters
        total_income = tx_qs.filter(type='EARNING').aggregate(total=Sum('value'))['total'] or Decimal('0.00')
        total_expense = tx_qs.filter(type='EXPENSE').aggregate(total=Sum('value'))['total'] or Decimal('0.00')
        net_flow = total_income - total_expense
        savings_rate = ((net_flow / total_income) * 100) if total_income > 0 else Decimal('0.00')

        # Build PDF
        buf = BytesIO()
        doc = SimpleDocTemplate(
            buf,
            pagesize=A4,
            leftMargin=40,
            rightMargin=40,
            topMargin=55,
            bottomMargin=55,
        )

        styles = getSampleStyleSheet()
        title_style = ParagraphStyle(
            'ReportTitle',
            parent=styles['Heading1'],
            fontName=PDF_FONT_BOLD,
            fontSize=18,
            leading=22,
            textColor=colors.HexColor('#0F172A'),
            alignment=1,  # Center
            spaceAfter=4,
        )
        subtitle_style = ParagraphStyle(
            'ReportSubtitle',
            parent=styles['Normal'],
            fontName=PDF_FONT_REGULAR,
            fontSize=10,
            leading=14,
            textColor=colors.HexColor('#475569'),
            alignment=1,
            spaceAfter=15,
        )
        h2_style = ParagraphStyle(
            'ReportH2',
            parent=styles['Heading2'],
            fontName=PDF_FONT_BOLD,
            fontSize=12,
            leading=16,
            textColor=colors.HexColor('#1E293B'),
            spaceBefore=12,
            spaceAfter=6,
        )
        cell_style = ParagraphStyle(
            'CellText',
            parent=styles['Normal'],
            fontName=PDF_FONT_REGULAR,
            fontSize=8.5,
            leading=11,
            textColor=colors.HexColor('#1E293B'),
        )
        cell_bold = ParagraphStyle(
            'CellTextBold',
            parent=cell_style,
            fontName=PDF_FONT_BOLD,
        )

        elements = []

        # Title & Subtitle
        elements.append(Paragraph("BÁO CÁO TÀI CHÍNH CÁ NHÂN (FINANCIAL STATEMENT)", title_style))
        sub_text = (
            f"Kỳ báo cáo: {start_date.strftime('%d/%m/%Y')} - {end_date.strftime('%d/%m/%Y')} | "
            f"Người dùng: {escape(user.first_name)} {escape(user.last_name)} ({escape(user.email)}) | "
            f"Ví: {escape(wallet.name)}"
        )
        elements.append(Paragraph(sub_text, subtitle_style))

        # KPI Summary Table (4 Cards)
        kpi_data = [
            [
                Paragraph("<b>Tổng Thu Nhập (Income)</b>", cell_style),
                Paragraph("<b>Tổng Chi Tiêu (Expense)</b>", cell_style),
                Paragraph("<b>Dòng Tiền Ròng (Net Flow)</b>", cell_style),
                Paragraph("<b>Tỷ Lệ Tiết Kiệm (Savings Rate)</b>", cell_style),
            ],
            [
                Paragraph(f"<font size=12 color='#15803D'><b>+{total_income:,.0f} đ</b></font>".replace(',', '.'), cell_style),
                Paragraph(f"<font size=12 color='#DC2626'><b>-{total_expense:,.0f} đ</b></font>".replace(',', '.'), cell_style),
                Paragraph(f"<font size=12 color='{'#15803D' if net_flow >= 0 else '#DC2626'}'><b>{net_flow:,.0f} đ</b></font>".replace(',', '.'), cell_style),
                Paragraph(f"<font size=12 color='#2563EB'><b>{savings_rate:.1f}%</b></font>", cell_style),
            ]
        ]
        kpi_table = Table(kpi_data, colWidths=[128, 128, 128, 131])
        kpi_table.setStyle(TableStyle([
            ('BACKGROUND', (0, 0), (-1, -1), colors.HexColor('#F8FAFC')),
            ('BOX', (0, 0), (-1, -1), 1, colors.HexColor('#CBD5E1')),
            ('INNERGRID', (0, 0), (-1, -1), 0.5, colors.HexColor('#E2E8F0')),
            ('TOPPADDING', (0, 0), (-1, -1), 8),
            ('BOTTOMPADDING', (0, 0), (-1, -1), 8),
            ('ALIGN', (0, 0), (-1, -1), 'CENTER'),
        ]))
        elements.append(kpi_table)
        elements.append(Spacer(1, 12))

        # Category Breakdown
        elements.append(Paragraph("1. Phân Bổ Chi Tiêu Theo Danh Mục (Category Breakdown)", h2_style))
        cat_qs = (
            tx_qs.filter(type='EXPENSE')
            .values('label__name')
            .annotate(total=Sum('value'), count=models.Count('id'))
            .order_by('-total')
        )
        cat_rows = [
            [
                Paragraph("<b>Danh Mục</b>", cell_bold),
                Paragraph("<b>Số Giao Dịch</b>", cell_bold),
                Paragraph("<b>Tổng Chi (VND)</b>", cell_bold),
                Paragraph("<b>Tỷ Lệ (%)</b>", cell_bold),
            ]
        ]
        for c in cat_qs:
            c_name = escape(c['label__name'] or 'Không phân loại')
            c_tot = c['total'] or Decimal('0.00')
            c_pct = (c_tot / total_expense * 100) if total_expense > 0 else 0
            cat_rows.append([
                Paragraph(c_name, cell_style),
                Paragraph(str(c['count']), cell_style),
                Paragraph(f"{c_tot:,.0f} đ".replace(',', '.'), cell_style),
                Paragraph(f"{c_pct:.1f}%", cell_style),
            ])
        if len(cat_rows) == 1:
            cat_rows.append([Paragraph("Không có giao dịch chi tiêu trong kỳ.", cell_style), Paragraph("-", cell_style), Paragraph("0 đ", cell_style), Paragraph("0%", cell_style)])

        cat_table = Table(cat_rows, colWidths=[180, 110, 140, 85])
        cat_table.setStyle(TableStyle([
            ('BACKGROUND', (0, 0), (-1, 0), colors.HexColor('#0F172A')),
            ('TEXTCOLOR', (0, 0), (-1, 0), colors.white),
            ('ALIGN', (0, 0), (-1, -1), 'LEFT'),
            ('ROWBACKGROUNDS', (0, 1), (-1, -1), [colors.white, colors.HexColor('#F8FAFC')]),
            ('GRID', (0, 0), (-1, -1), 0.5, colors.HexColor('#E2E8F0')),
            ('TOPPADDING', (0, 0), (-1, -1), 5),
            ('BOTTOMPADDING', (0, 0), (-1, -1), 5),
        ]))
        # Update header text color in Paragraph
        for i in range(4):
            cat_rows[0][i].style.textColor = colors.white
        elements.append(cat_table)
        elements.append(Spacer(1, 14))

        # Detailed Transactions Table
        total_tx_count = tx_qs.count()
        trunc_note = ", hiển thị 150 giao dịch gần nhất" if total_tx_count > 150 else ""
        elements.append(Paragraph(f"2. Sao Kê Chi Tiết Giao Dịch ({total_tx_count} giao dịch{trunc_note})", h2_style))
        tx_rows = [
            [
                Paragraph("<b>STT</b>", cell_bold),
                Paragraph("<b>Ngày</b>", cell_bold),
                Paragraph("<b>Tiêu Đề Giao Dịch</b>", cell_bold),
                Paragraph("<b>Danh Mục</b>", cell_bold),
                Paragraph("<b>Loại</b>", cell_bold),
                Paragraph("<b>Số Tiền (VND)</b>", cell_bold),
            ]
        ]
        for idx, tx in enumerate(tx_qs[:150], start=1):  # Cap at 150 for page budget
            is_inc = tx.type == 'EARNING'
            color_hex = "#15803D" if is_inc else "#DC2626"
            sign = "+" if is_inc else "-"
            amt_text = f"<font color='{color_hex}'><b>{sign}{tx.value:,.0f} đ</b></font>".replace(',', '.')
            tx_rows.append([
                Paragraph(str(idx), cell_style),
                Paragraph(tx.date.strftime('%d/%m/%Y'), cell_style),
                Paragraph(escape(tx.title[:38]), cell_style),
                Paragraph(escape(tx.label.name) if tx.label else "-", cell_style),
                Paragraph("Thu" if is_inc else "Chi", cell_style),
                Paragraph(amt_text, cell_style),
            ])
        if len(tx_rows) == 1:
            tx_rows.append([Paragraph("-", cell_style), Paragraph("-", cell_style), Paragraph("Không có giao dịch phù hợp.", cell_style), Paragraph("-", cell_style), Paragraph("-", cell_style), Paragraph("0 đ", cell_style)])

        for i in range(6):
            tx_rows[0][i].style.textColor = colors.white

        tx_table = Table(tx_rows, colWidths=[30, 65, 175, 105, 45, 95])
        tx_table.setStyle(TableStyle([
            ('BACKGROUND', (0, 0), (-1, 0), colors.HexColor('#0F172A')),
            ('TEXTCOLOR', (0, 0), (-1, 0), colors.white),
            ('ALIGN', (0, 0), (-1, -1), 'LEFT'),
            ('ROWBACKGROUNDS', (0, 1), (-1, -1), [colors.white, colors.HexColor('#F8FAFC')]),
            ('GRID', (0, 0), (-1, -1), 0.5, colors.HexColor('#E2E8F0')),
            ('TOPPADDING', (0, 0), (-1, -1), 4),
            ('BOTTOMPADDING', (0, 0), (-1, -1), 4),
        ]))
        elements.append(tx_table)

        doc.build(elements, canvasmaker=NumberedCanvas)
        buf.seek(0)

        filename = f"bao_cao_tai_chinh_{start_date.isoformat()}_{end_date.isoformat()}.pdf"
        response = HttpResponse(buf.getvalue(), content_type='application/pdf')
        response['Content-Disposition'] = f'attachment; filename="{filename}"'
        return response


