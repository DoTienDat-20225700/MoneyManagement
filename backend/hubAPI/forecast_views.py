import csv
from datetime import timedelta
from decimal import Decimal
from io import BytesIO

import openpyxl
from openpyxl.chart import LineChart, Reference
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.utils import get_column_letter
from openpyxl.worksheet.page import PageMargins
from django.db.models import Min
from django.http import HttpResponse
from django.utils import timezone
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from hubModels.services.forecasting_inputs import get_daily_variable_spending
from .reports_views import inject_formula_cache, sanitize_csv_cell
from .utils import request_wallet


def _get_variable_history(wallet):
    today = timezone.localdate()
    first = wallet.transactions.filter(
        type='EXPENSE', update_wallet=True,
        is_transfer=False, recurrent=False, base_transaction__isnull=True,
        date__lte=today,
    ).aggregate(first=Min('date'))['first']
    if first is None:
        return None, None, None
    start = max(first, today - timedelta(days=1094))
    rows = get_daily_variable_spending(wallet, end=today, days=(today - start).days + 1)
    return start, today, rows


class ForecastHistoryExportAPIView(APIView):
    permission_classes = (IsAuthenticated,)

    def get(self, request):
        wallet = request_wallet(request)
        start, today, rows = _get_variable_history(wallet)
        if rows is None:
            return Response({'message': 'Chưa có lịch sử chi tiêu biến đổi để xuất.'}, status=400)
        language = request.query_params.get('lang')
        localized_columns = {
            'vi': ('Ngày', 'Chi tiêu biến đổi (VND)'),
            'en': ('Date', 'Variable spending (VND)'),
        }.get(language)
        filename = (
            f"moneymanager-{'chi-tieu-bien-doi' if language == 'vi' else 'variable-spending'}"
            f"_{start.isoformat()}_{today.isoformat()}.csv"
        )
        response = HttpResponse(content_type='text/csv; charset=utf-8')
        response['Content-Disposition'] = f'attachment; filename="{filename}"'
        response['Access-Control-Expose-Headers'] = 'Content-Disposition'
        response['Cache-Control'] = 'no-store'
        writer = csv.writer(response)
        if localized_columns:
            response.write('\ufeff')
        writer.writerow(localized_columns or ('date', 'amount', 'type'))
        for day, amount in rows:
            row = (day.isoformat(), f'{amount:.2f}')
            writer.writerow(row if localized_columns else (*row, 'EXPENSE'))
        return response


class ForecastHistoryExcelExportAPIView(APIView):
    permission_classes = (IsAuthenticated,)

    def get(self, request):
        wallet = request_wallet(request)
        start, today, rows = _get_variable_history(wallet)
        if rows is None:
            return Response({'message': 'Chưa có lịch sử chi tiêu biến đổi để xuất.'}, status=400)

        is_en = request.query_params.get('lang') == 'en'
        weekdays = (
            ('Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun')
            if is_en
            else ('Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy', 'Chủ Nhật')
        )

        # MoneyManager forest-green palette
        primary_hex = "255941"
        deep_hex = "1B4532"
        sage_hex = "ECF1E7"
        canvas_hex = "F7F8F4"
        border_hex = "D9DFD3"
        text_dark = "222A25"
        text_muted = "546055"
        expense_hex = "A03239"
        expense_tint = "FBEAEA"
        weekend_tint = "F1F5EC"
        font_family = "Arial"

        thin_line = Side(style='thin', color=border_hex)
        med_primary = Side(style='medium', color=primary_hex)
        double_primary = Side(style='double', color=primary_hex)
        row_border = Border(bottom=thin_line)
        card_border = Border(left=thin_line, right=thin_line, top=thin_line, bottom=med_primary)
        total_border = Border(top=Side(style='thin', color=primary_hex), bottom=double_primary, left=thin_line, right=thin_line)
        header_border = Border(left=Side(style='thin', color=primary_hex), right=Side(style='thin', color=primary_hex),
                               top=med_primary, bottom=med_primary)

        def style_merged(sheet, c1, c2, r1, r2, fill, border):
            for r in range(r1, r2 + 1):
                for c in range(c1, c2 + 1):
                    cell = sheet.cell(row=r, column=c)
                    cell.fill = fill
                    cell.border = Border(
                        left=border.left if c == c1 else None,
                        right=border.right if c == c2 else None,
                        top=border.top if r == r1 else None,
                        bottom=border.bottom if r == r2 else None,
                    )

        wb = openpyxl.Workbook()
        wb.properties.title = "Variable Spending History" if is_en else "Lịch sử chi tiêu biến đổi"
        wb.properties.creator = "MoneyManager"
        ws = wb.active
        ws.title = "Variable spending" if is_en else "Chi tiêu biến đổi"
        ws.sheet_properties.tabColor = primary_hex
        ws.views.sheetView[0].showGridLines = False

        n_days = len(rows)
        last_data_row = 8 + n_days
        total_spend = sum((amt for _, amt in rows), Decimal('0.00'))
        avg_spend = total_spend / Decimal(n_days)
        max_spend = max((amt for _, amt in rows), default=Decimal('0.00'))
        active_days = sum(1 for _, amt in rows if amt > 0)

        ws.row_dimensions[1].height = 8
        ws.merge_cells('A2:K2')
        title_cell = ws['A2']
        title_cell.value = (
            "VARIABLE SPENDING HISTORY · MONEYMANAGER"
            if is_en
            else "LỊCH SỬ CHI TIÊU BIẾN ĐỔI · MONEYMANAGER"
        )
        title_cell.font = Font(name=font_family, size=14, bold=True, color="FFFFFF")
        title_cell.fill = PatternFill(start_color=primary_hex, end_color=primary_hex, fill_type="solid")
        title_cell.alignment = Alignment(horizontal="center", vertical="center")
        ws.row_dimensions[2].height = 40

        ws.merge_cells('A3:K3')
        meta_cell = ws['A3']
        meta_cell.value = (
            f"Wallet: {sanitize_csv_cell(wallet.name)}   |   Period: {start.strftime('%d/%m/%Y')} – {today.strftime('%d/%m/%Y')} ({n_days} days)"
            if is_en
            else f"Ví: {sanitize_csv_cell(wallet.name)}   |   Giai đoạn: {start.strftime('%d/%m/%Y')} – {today.strftime('%d/%m/%Y')} ({n_days} ngày)"
        )
        meta_cell.font = Font(name=font_family, size=9.5, color=text_muted)
        meta_cell.alignment = Alignment(horizontal="center", vertical="center")
        ws.row_dimensions[3].height = 22
        style_merged(ws, 1, 11, 3, 3, PatternFill(start_color=sage_hex, end_color=sage_hex, fill_type="solid"),
                     Border(bottom=thin_line, left=thin_line, right=thin_line))

        ws.row_dimensions[4].height = 18
        ws.row_dimensions[5].height = 28
        ws.row_dimensions[6].height = 10
        ws.row_dimensions[7].height = 8

        kpi_cards = [
            (1, 2, "TOTAL SPENDING" if is_en else "TỔNG CHI BIẾN ĐỔI",
             f'=SUM(C9:C{last_data_row})', '#,##0" ₫"', expense_hex, expense_tint),
            (3, 4, "DAILY AVERAGE" if is_en else "TRUNG BÌNH / NGÀY",
             f'=AVERAGE(C9:C{last_data_row})', '#,##0" ₫"', primary_hex, canvas_hex),
            (5, 7, "HIGHEST DAY" if is_en else "NGÀY CHI CAO NHẤT",
             f'=MAX(C9:C{last_data_row})', '#,##0" ₫"', expense_hex, expense_tint),
            (8, 11, "ACTIVE DAYS" if is_en else "SỐ NGÀY CÓ CHI TIÊU",
             f'=COUNTIF(C9:C{last_data_row},">0")',
             f'0" / {n_days} days"' if is_en else f'0" / {n_days} ngày"', primary_hex, sage_hex),
        ]
        for c1, c2, lbl, formula, fmt, val_color, bg in kpi_cards:
            ws.merge_cells(start_row=4, start_column=c1, end_row=4, end_column=c2)
            ws.merge_cells(start_row=5, start_column=c1, end_row=5, end_column=c2)
            lc = ws.cell(row=4, column=c1, value=lbl)
            lc.font = Font(name=font_family, size=8.5, bold=True, color=text_muted)
            lc.alignment = Alignment(horizontal="center", vertical="bottom")
            vc = ws.cell(row=5, column=c1, value=formula)
            vc.font = Font(name=font_family, size=13, bold=True, color=val_color)
            vc.alignment = Alignment(horizontal="center", vertical="center")
            vc.number_format = fmt
            style_merged(ws, c1, c2, 4, 5, PatternFill(start_color=bg, end_color=bg, fill_type="solid"), card_border)

        headers = (
            ("Date", "Day", "Variable spending (VND)", "Status")
            if is_en
            else ("Ngày", "Thứ", "Chi tiêu biến đổi (VND)", "Trạng thái")
        )
        header_aligns = ("center", "center", "right", "center")
        ws.row_dimensions[8].height = 28
        header_fill = PatternFill(start_color=deep_hex, end_color=deep_hex, fill_type="solid")
        for idx, (text, align) in enumerate(zip(headers, header_aligns), start=1):
            hc = ws.cell(row=8, column=idx, value=text)
            hc.font = Font(name=font_family, size=10, bold=True, color="FFFFFF")
            hc.fill = header_fill
            hc.alignment = Alignment(horizontal=align, vertical="center")
            hc.border = header_border

        white_fill = PatternFill(start_color="FFFFFF", end_color="FFFFFF", fill_type="solid")
        zebra_fill = PatternFill(start_color=canvas_hex, end_color=canvas_hex, fill_type="solid")
        wk_fill = PatternFill(start_color=weekend_tint, end_color=weekend_tint, fill_type="solid")
        exp_fill = PatternFill(start_color=expense_tint, end_color=expense_tint, fill_type="solid")

        for r_idx, (day, amount) in enumerate(rows, start=9):
            ws.row_dimensions[r_idx].height = 21
            is_weekend = day.weekday() >= 5
            base_fill = wk_fill if is_weekend else (zebra_fill if r_idx % 2 == 0 else white_fill)
            has_spend = amount > 0

            c_date = ws.cell(row=r_idx, column=1, value=day)
            c_date.number_format = 'dd/mm/yyyy'
            c_date.font = Font(name=font_family, size=9.5, color=text_dark)
            c_date.alignment = Alignment(horizontal="center", vertical="center")
            c_date.fill = base_fill

            c_day = ws.cell(row=r_idx, column=2, value=weekdays[day.weekday()])
            c_day.font = Font(name=font_family, size=9.5, bold=is_weekend, color=primary_hex if is_weekend else text_muted)
            c_day.alignment = Alignment(horizontal="center", vertical="center")
            c_day.fill = base_fill

            c_amt = ws.cell(row=r_idx, column=3, value=float(amount))
            c_amt.number_format = '#,##0'
            c_amt.font = Font(name=font_family, size=9.5, bold=has_spend, color=expense_hex if has_spend else "94A3B8")
            c_amt.alignment = Alignment(horizontal="right", vertical="center")
            c_amt.fill = base_fill

            c_status = ws.cell(
                row=r_idx, column=4,
                value=("Spent" if has_spend else "Zero") if is_en else ("Có chi tiêu" if has_spend else "Không ghi nhận"),
            )
            c_status.font = Font(name=font_family, size=9, bold=has_spend, color=expense_hex if has_spend else "94A3B8")
            c_status.alignment = Alignment(horizontal="center", vertical="center")
            c_status.fill = exp_fill if has_spend else base_fill

            for cell in (c_date, c_day, c_amt, c_status):
                cell.border = row_border

        tot_row = last_data_row + 1
        ws.row_dimensions[tot_row].height = 26
        total_fill = PatternFill(start_color=sage_hex, end_color=sage_hex, fill_type="solid")
        ws.merge_cells(start_row=tot_row, start_column=1, end_row=tot_row, end_column=2)
        tl = ws.cell(row=tot_row, column=1,
                     value=f"TOTAL ({n_days} days)" if is_en else f"TỔNG CỘNG ({n_days} ngày)")
        tl.font = Font(name=font_family, size=10, bold=True, color=deep_hex)
        tl.alignment = Alignment(horizontal="right", vertical="center")
        tv = ws.cell(row=tot_row, column=3, value=f'=SUM(C9:C{last_data_row})')
        tv.font = Font(name=font_family, size=10.5, bold=True, color=expense_hex)
        tv.alignment = Alignment(horizontal="right", vertical="center")
        tv.number_format = '#,##0" ₫"'
        for c_i in range(1, 5):
            cc = ws.cell(row=tot_row, column=c_i)
            cc.fill = total_fill
            cc.border = total_border

        # Line chart showing daily variable spending trend
        chart = LineChart()
        chart.title = "Daily variable spending (VND)" if is_en else "Biểu đồ chi tiêu biến đổi theo ngày (VND)"
        chart.style = 2
        chart.legend = None
        chart.y_axis.numFmt = '#,##0'
        chart.x_axis.tickLblPos = "low"
        data_ref = Reference(ws, min_col=3, min_row=8, max_row=last_data_row)
        cats_ref = Reference(ws, min_col=1, min_row=9, max_row=last_data_row)
        chart.add_data(data_ref, titles_from_data=True)
        chart.set_categories(cats_ref)
        series = chart.series[0]
        series.graphicalProperties.line.solidFill = primary_hex
        series.graphicalProperties.line.width = 20000
        series.smooth = True
        chart.width = 18
        chart.height = 10
        ws.add_chart(chart, "F8")

        widths = {'A': 14, 'B': 12, 'C': 24, 'D': 18, 'E': 3,
                  'F': 11, 'G': 11, 'H': 11, 'I': 11, 'J': 11, 'K': 11}
        for col_letter, width in widths.items():
            ws.column_dimensions[col_letter].width = width

        ws.auto_filter.ref = f"A8:D{last_data_row}"
        ws.freeze_panes = "A9"
        ws.page_setup.orientation = ws.ORIENTATION_LANDSCAPE
        ws.page_setup.paperSize = ws.PAPERSIZE_A4
        ws.sheet_properties.pageSetUpPr.fitToPage = True
        ws.page_setup.fitToWidth = 1
        ws.page_setup.fitToHeight = 0
        ws.page_margins = PageMargins(left=0.4, right=0.4, top=0.5, bottom=0.55, header=0.25, footer=0.3)
        ws.print_options.horizontalCentered = True
        ws.print_title_rows = "8:8"
        ws.oddFooter.left.text = "MoneyManager · Variable Spending History" if is_en else "MoneyManager · Lịch sử chi tiêu biến đổi"
        ws.oddFooter.right.text = "Trang &P / &N"

        buf = BytesIO()
        wb.save(buf)
        cache = {
            'A5': float(total_spend),
            'C5': float(avg_spend),
            'E5': float(max_spend),
            'H5': active_days,
            f'C{tot_row}': float(total_spend),
        }
        final_bytes = inject_formula_cache(buf.getvalue(), {'xl/worksheets/sheet1.xml': cache})
        filename = (
            f"moneymanager-{'variable-spending' if is_en else 'chi-tieu-bien-doi'}"
            f"_{start.isoformat()}_{today.isoformat()}.xlsx"
        )
        response = HttpResponse(
            final_bytes,
            content_type='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        )
        response['Content-Disposition'] = f'attachment; filename="{filename}"'
        response['Access-Control-Expose-Headers'] = 'Content-Disposition'
        response['Cache-Control'] = 'no-store'
        return response
