from decimal import Decimal, InvalidOperation
from rest_framework import status
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView
from django.core.exceptions import ValidationError
from django.db import transaction
from rest_framework import serializers

from hubModels.models import CreditCardDetails, HubUser, TransferTransaction, Wallet
from hubAPI.utils import custom_user_error_response
from .transfer_views import TransferRequestSerializer


class PaymentWalletSerializer(serializers.Serializer):
    wallet_id = serializers.IntegerField(min_value=1)
    payment_wallet_id = serializers.IntegerField(min_value=1, allow_null=True)


def _lock_wallets(user, *wallet_ids):
    return {
        wallet.pk: wallet for wallet in Wallet.objects.select_for_update().filter(
            user=user, pk__in=[pk for pk in wallet_ids if pk is not None],
        ).order_by('pk')
    }


def _validate_payment_wallet(payment_wallet_id, wallets):
    if payment_wallet_id is not None:
        wallet = wallets.get(payment_wallet_id)
        if wallet is None or wallet.wallet_type == 'CREDIT':
            raise serializers.ValidationError({
                'payment_wallet_id': 'Hãy chọn một ví thanh toán của bạn.',
            })


class CardSettingsSerializer(serializers.Serializer):
    wallet_id = serializers.IntegerField(min_value=1, required=False)
    payment_wallet_id = serializers.IntegerField(min_value=1, allow_null=True, required=False)
    name = serializers.CharField(max_length=60, default='Thẻ tín dụng')
    credit_limit = serializers.DecimalField(max_digits=15, decimal_places=2, min_value=Decimal('0.01'))
    statement_day = serializers.IntegerField(min_value=1, max_value=28, default=20)
    payment_due_day = serializers.IntegerField(min_value=1, max_value=28, default=5)
    interest_rate = serializers.DecimalField(max_digits=5, decimal_places=2, min_value=0, max_value=100, default=20)


class CreditCardAPIView(APIView):
    permission_classes = (IsAuthenticated,)

    def get(self, request):
        """Lấy danh sách tất cả thẻ tín dụng và tóm tắt kỳ sao kê."""
        user: HubUser = request.user
        cards = CreditCardDetails.objects.filter(wallet__user=user).select_related('wallet')
        summaries = [card.get_statement_summary() for card in cards]
        return Response({'success': True, 'credit_cards': summaries}, status=status.HTTP_200_OK)

    @transaction.atomic
    def post(self, request):
        """Thiết lập hoặc tạo mới cấu hình thẻ tín dụng cho một ví."""
        user: HubUser = request.user
        data = request.data or {}
        serializer = CardSettingsSerializer(data=data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data

        wallet_id = data.get('wallet_id')
        payment_wallet_id = data.get('payment_wallet_id')
        wallets = _lock_wallets(user, wallet_id, payment_wallet_id)
        _validate_payment_wallet(payment_wallet_id, wallets)
        name = str(data.get('name', 'Thẻ tín dụng')).strip()
        credit_limit = data.get('credit_limit')
        statement_day = data.get('statement_day', 20)
        payment_due_day = data.get('payment_due_day', 5)
        interest_rate = data.get('interest_rate', '20.00')

        if not credit_limit:
            return custom_user_error_response("Hạn mức tín dụng (credit_limit) là bắt buộc.", 400)

        try:
            limit_dec = Decimal(str(credit_limit))
            statement_day_int = int(statement_day)
            due_day_int = int(payment_due_day)
            interest_dec = Decimal(str(interest_rate))
        except (InvalidOperation, ValueError, TypeError):
            return custom_user_error_response("Thông số thẻ tín dụng không hợp lệ.", 400)

        if not (1 <= statement_day_int <= 31) or not (1 <= due_day_int <= 31):
            return custom_user_error_response("Ngày chốt sao kê và hạn thanh toán phải từ 1 đến 31.", 400)

        if wallet_id:
            wallet = wallets.get(wallet_id)
            if wallet is None:
                return custom_user_error_response("Ví được chỉ định không tồn tại.", 404)
            if wallet.wallet_type != 'CREDIT':
                return custom_user_error_response('Không thể đổi một ví thường thành thẻ tín dụng.', 400)
            if hasattr(wallet, 'credit_details') and limit_dec != wallet.credit_details.credit_limit:
                return custom_user_error_response('Không thể thay đổi hạn mức thẻ đã tạo.', 400)
        else:
            # Tạo ví mới dành riêng cho thẻ tín dụng này
            wallet = Wallet.objects.create(
                user=user,
                name=name,
                wallet_type='CREDIT',
                current_amount=limit_dec,
            )

        defaults = {
            'credit_limit': limit_dec,
            'statement_day': statement_day_int,
            'payment_due_day': due_day_int,
            'interest_rate': interest_dec,
        }
        if 'payment_wallet_id' in data:
            defaults['payment_wallet_id'] = payment_wallet_id
        card, created = CreditCardDetails.objects.update_or_create(wallet=wallet, defaults=defaults)
        wallet.wallet_type = 'CREDIT'
        wallet.save(update_fields=['wallet_type'])

        return Response({
            'success': True,
            'message': 'Đã lưu cấu hình thẻ tín dụng thành công.',
            'card': card.get_statement_summary(),
        }, status=status.HTTP_201_CREATED if created else status.HTTP_200_OK)

    @transaction.atomic
    def patch(self, request):
        serializer = PaymentWalletSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        wallet_id = serializer.validated_data['wallet_id']
        payment_wallet_id = serializer.validated_data['payment_wallet_id']
        wallets = _lock_wallets(request.user, wallet_id, payment_wallet_id)
        card = CreditCardDetails.objects.filter(wallet_id=wallet_id, wallet__user=request.user).first()
        if card is None:
            return custom_user_error_response('Không tìm thấy thẻ tín dụng của bạn.', 404)
        _validate_payment_wallet(payment_wallet_id, wallets)
        card.payment_wallet_id = payment_wallet_id
        card.save(update_fields=['payment_wallet'])
        return Response({'card': card.get_statement_summary()})


class CreditCardPayAPIView(APIView):
    permission_classes = (IsAuthenticated,)

    def post(self, request):
        """Thanh toán dư nợ thẻ tín dụng từ một ví thông thường."""
        user: HubUser = request.user
        data = request.data or {}
        if not isinstance(data, dict):
            return custom_user_error_response('Dữ liệu không hợp lệ.', 400)
        serializer = TransferRequestSerializer(data={**data, 'to_wallet_id': data.get('credit_wallet_id')})
        serializer.is_valid(raise_exception=True)
        values = serializer.validated_data
        if not CreditCardDetails.objects.filter(wallet_id=values['to_wallet_id'], wallet__user=user).exists():
            return custom_user_error_response('Không tìm thấy thẻ tín dụng của bạn.', 404)

        try:
            transfer = TransferTransaction.execute_transfer(
                user=user,
                from_wallet_id=values['from_wallet_id'],
                to_wallet_id=values['to_wallet_id'],
                amount=values['amount'],
                tx_date=values.get('date'),
                description="Thanh toán dư nợ thẻ tín dụng",
            )
            return Response({
                'success': True,
                'message': f"Đã thanh toán thành công {transfer.amount:,.0f} đ cho thẻ tín dụng.",
                'transfer_id': transfer.id,
            }, status=status.HTTP_200_OK)
        except ValidationError as ve:
            msg = ve.message_dict if hasattr(ve, 'message_dict') else str(ve)
            return custom_user_error_response(msg, 400)
