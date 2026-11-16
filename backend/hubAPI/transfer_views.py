from decimal import Decimal
from rest_framework import status
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView
from django.core.exceptions import ValidationError

from hubModels.models import HubUser, TransferTransaction, Wallet
from hubAPI.utils import custom_user_error_response


class TransferAPIView(APIView):
    permission_classes = (IsAuthenticated,)

    def get(self, request):
        user: HubUser = request.user
        transfers = TransferTransaction.objects.filter(user=user).select_related('from_wallet', 'to_wallet')
        data = [
            {
                'id': t.id,
                'from_wallet_id': t.from_wallet_id,
                'from_wallet_name': t.from_wallet.name,
                'to_wallet_id': t.to_wallet_id,
                'to_wallet_name': t.to_wallet.name,
                'amount': f"{t.amount:.2f}",
                'fee': f"{t.fee:.2f}",
                'date': t.date.isoformat(),
                'description': t.description,
                'created_at': t.created_at.isoformat(),
            }
            for t in transfers
        ]
        return Response({'success': True, 'transfers': data}, status=status.HTTP_200_OK)

    def post(self, request):
        user: HubUser = request.user
        data = request.data or {}

        from_wallet_id = data.get('from_wallet_id')
        to_wallet_id = data.get('to_wallet_id')
        amount = data.get('amount')
        fee = data.get('fee', 0)
        tx_date = data.get('date')
        description = str(data.get('description', '')).strip()

        if not from_wallet_id or not to_wallet_id:
            return custom_user_error_response("from_wallet_id và to_wallet_id là bắt buộc.", 400)
        if not amount:
            return custom_user_error_response("Số tiền chuyển (amount) là bắt buộc.", 400)

        try:
            from_wallet_id = int(from_wallet_id)
            to_wallet_id = int(to_wallet_id)
        except (ValueError, TypeError):
            return custom_user_error_response("ID ví phải là số nguyên.", 400)

        parsed_date = None
        if tx_date:
            try:
                from datetime import date
                parsed_date = date.fromisoformat(str(tx_date)[:10])
            except ValueError:
                return custom_user_error_response("Ngày chuyển phải có định dạng YYYY-MM-DD.", 400)

        try:
            transfer = TransferTransaction.execute_transfer(
                user=user,
                from_wallet_id=from_wallet_id,
                to_wallet_id=to_wallet_id,
                amount=amount,
                fee=fee,
                tx_date=parsed_date,
                description=description,
            )
            return Response({
                'success': True,
                'message': f"Đã chuyển thành công {transfer.amount:,.0f} đ từ {transfer.from_wallet.name} sang {transfer.to_wallet.name}.",
                'transfer': {
                    'id': transfer.id,
                    'from_wallet_id': transfer.from_wallet_id,
                    'to_wallet_id': transfer.to_wallet_id,
                    'amount': f"{transfer.amount:.2f}",
                    'fee': f"{transfer.fee:.2f}",
                    'date': transfer.date.isoformat(),
                    'description': transfer.description,
                }
            }, status=status.HTTP_201_CREATED)
        except ValidationError as ve:
            msg = ve.message_dict if hasattr(ve, 'message_dict') else str(ve)
            return custom_user_error_response(msg, 400)
        except Exception as e:
            return custom_user_error_response(f"Lỗi khi thực hiện chuyển tiền: {e}", 500)
