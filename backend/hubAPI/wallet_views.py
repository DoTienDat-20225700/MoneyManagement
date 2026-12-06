from decimal import Decimal
from django.db import transaction
from django.db.models import Q, Sum, Value
from django.db.models.functions import Coalesce
from rest_framework import serializers
from rest_framework.exceptions import NotFound, MethodNotAllowed
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from hubModels.cycles import current_cycle
from hubModels.models import Wallet
from hubModels.serializers import WalletSerializer


class NewWalletSerializer(serializers.Serializer):
    name = serializers.CharField(max_length=60)
    wallet_type = serializers.ChoiceField(
        choices=['REGULAR', 'SAVINGS'], default='REGULAR')
    current_amount = serializers.DecimalField(
        max_digits=15, decimal_places=2, min_value=0, default=0)


class WalletListAPIView(APIView):
    permission_classes = (IsAuthenticated,)

    def get(self, request, wallet_pk=None):
        start, end = current_cycle(request.user.monthly_cycle_start_day)
        tx_range = Q(transactions__is_transfer=False, transactions__date__range=(start, end))
        wallets = Wallet.objects.filter(user=request.user).prefetch_related('labels').annotate(
            _monthly_earnings=Coalesce(Sum('transactions__value', filter=tx_range & Q(transactions__type='EARNING')), Value(Decimal('0.00'))),
            _monthly_expenses=Coalesce(Sum('transactions__value', filter=tx_range & Q(transactions__type='EXPENSE')), Value(Decimal('0.00'))),
        ).order_by('id')
        if wallet_pk is not None:
            wallet = wallets.filter(pk=wallet_pk).first()
            if not wallet:
                raise NotFound()
            return Response(WalletSerializer(wallet).data)
        return Response(WalletSerializer(wallets, many=True).data)

    def post(self, request, wallet_pk=None):
        if wallet_pk is not None:
            raise MethodNotAllowed('POST')
        serializer = NewWalletSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        wallet = Wallet.objects.create(
            user=request.user, **serializer.validated_data)
        return Response(WalletSerializer(wallet).data, status=201)

    def patch(self, request, wallet_pk=None):
        if wallet_pk is None:
            raise MethodNotAllowed('PATCH')
        serializer = NewWalletSerializer(data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        # Opening balance and wallet type are immutable here; use the balance form
        # and the dedicated card setup instead of silently rewriting history.
        if set(serializer.validated_data) - {'name'}:
            return Response({'message': 'Chỉ có thể đổi tên ví tại đây.'}, status=400)
        wallet = Wallet.objects.filter(pk=wallet_pk, user=request.user).first()
        if not wallet:
            raise NotFound()
        wallet.name = serializer.validated_data.get('name', wallet.name)
        wallet.save(update_fields=['name'])
        return Response(WalletSerializer(wallet).data)

    def delete(self, request, wallet_pk=None):
        if wallet_pk is None:
            raise MethodNotAllowed('DELETE')
        with transaction.atomic():
            wallets = list(Wallet.objects.select_for_update().filter(
                user=request.user).order_by('pk'))
            wallet = next((w for w in wallets if w.pk == wallet_pk), None)
            if not wallet:
                raise NotFound()
            if len(wallets) <= 1:
                return Response({'message': 'Bạn cần giữ lại ít nhất một ví.'}, status=400)
            if (wallet.current_amount or wallet.transactions.exists() or wallet.labels.exists()
                    or wallet.debts.exists() or wallet.category_budgets.exists()
                    or wallet.saving_plans.exists() or wallet.transfers_in.exists()
                    or wallet.transfers_out.exists() or hasattr(wallet, 'credit_details')):
                return Response({'message': 'Chỉ có thể xóa ví trống, số dư bằng 0 và chưa có dữ liệu.'}, status=400)
            wallet.delete()
        return Response(status=204)
