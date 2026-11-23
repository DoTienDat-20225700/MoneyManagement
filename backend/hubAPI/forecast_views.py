import csv
from datetime import timedelta

from django.db.models import Min
from django.http import HttpResponse
from django.utils import timezone
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from hubModels.services.forecasting_inputs import get_daily_variable_spending
from .utils import request_wallet


class ForecastHistoryExportAPIView(APIView):
    permission_classes = (IsAuthenticated,)

    def get(self, request):
        wallet = request_wallet(request)
        today = timezone.localdate()
        first = wallet.transactions.filter(type='EXPENSE', update_wallet=True,
                                           is_transfer=False, recurrent=False, base_transaction__isnull=True,
                                           date__lte=today).aggregate(first=Min('date'))['first']
        if first is None:
            return Response({'message': 'Chưa có lịch sử chi tiêu biến đổi để xuất.'}, status=400)
        start = max(first, today - timedelta(days=1094))
        rows = get_daily_variable_spending(
            wallet, end=today, days=(today - start).days + 1)
        response = HttpResponse(content_type='text/csv; charset=utf-8')
        response['Content-Disposition'] = 'attachment; filename="forecast-spending-history.csv"'
        response['Cache-Control'] = 'no-store'
        writer = csv.writer(response)
        writer.writerow(['date', 'amount', 'type'])
        for day, amount in rows:
            writer.writerow([day.isoformat(), f'{amount:.2f}', 'EXPENSE'])
        return response
