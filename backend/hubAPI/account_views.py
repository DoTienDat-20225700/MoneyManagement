import json

from django.conf import settings
from django.core.exceptions import ValidationError
from django.db import IntegrityError, transaction, connection
from django.http import HttpResponse
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import serializers
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView
from rest_framework_simplejwt.token_blacklist.models import OutstandingToken, BlacklistedToken

from hubModels.models import HubUser
from hubModels.services.account_backup import export_account, restore_account
from .password_reset import RecoveryThrottle


class AccountConfirmThrottle(RecoveryThrottle):
    scope = 'account-confirm'
    setting = 'PASSWORD_RESET_REQUEST_LIMIT'

    def allow_request(self, request, view):
        return request.method == 'GET' or super().allow_request(request, view)


class ConfirmAccountSerializer(serializers.Serializer):
    password = serializers.CharField(
        max_length=128, trim_whitespace=False, write_only=True)

    def validate_password(self, value):
        if not self.context['user'].check_password(value):
            raise serializers.ValidationError('Mật khẩu hiện tại không đúng.')
        return value


class AccountBackupAPIView(APIView):
    permission_classes = (IsAuthenticated,)
    throttle_classes = (AccountConfirmThrottle,)

    def get(self, request):
        already_in_transaction = connection.in_atomic_block
        with transaction.atomic():
            if not already_in_transaction and connection.vendor == 'postgresql':
                with connection.cursor() as cursor:
                    cursor.execute(
                        'SET TRANSACTION ISOLATION LEVEL REPEATABLE READ')
            user = get_object_or_404(
                HubUser.objects.select_for_update(), pk=request.user.pk)
            data = export_account(user)
        response = HttpResponse(json.dumps(
            data, ensure_ascii=False), content_type='application/json')
        response['Content-Disposition'] = f'attachment; filename="moneymanagement-backup-{timezone.localdate()}.json"'
        response['Cache-Control'] = 'no-store'
        return response

    def post(self, request):
        try:
            with transaction.atomic():
                user = get_object_or_404(
                    HubUser.objects.select_for_update(), pk=request.user.pk)
                serializer = ConfirmAccountSerializer(
                    data=request.data, context={'user': user})
                serializer.is_valid(raise_exception=True)
                backup = request.data.get('backup')
                if len(json.dumps(backup, ensure_ascii=False).encode('utf-8')) > 10 * 1024 * 1024:
                    return Response({'message': 'Bản sao lưu vượt quá 10 MB.'}, status=400)
                result = restore_account(user, backup)
        except (ValidationError, ValueError, TypeError, KeyError, IntegrityError):
            return Response({'message': 'Bản sao lưu không hợp lệ. Dữ liệu hiện có được giữ nguyên.'}, status=400)
        return Response(result, status=201)


class AccountDeleteAPIView(APIView):
    permission_classes = (IsAuthenticated,)
    throttle_classes = (AccountConfirmThrottle,)

    def post(self, request):
        with transaction.atomic():
            user = get_object_or_404(
                HubUser.objects.select_for_update(), pk=request.user.pk)
            serializer = ConfirmAccountSerializer(
                data=request.data, context={'user': user})
            serializer.is_valid(raise_exception=True)
            if request.data.get('confirm_email') != user.email:
                return Response({'message': 'Nhập đúng email tài khoản để xác nhận xóa.'}, status=400)
            for token in OutstandingToken.objects.filter(user=user):
                BlacklistedToken.objects.get_or_create(token=token)
            user.delete()
        response = Response(status=204)
        response.delete_cookie(settings.SIMPLE_JWT['AUTH_COOKIE'],
                               path=settings.SIMPLE_JWT['AUTH_COOKIE_PATH'],
                               domain=settings.SIMPLE_JWT['AUTH_COOKIE_DOMAIN'],
                               samesite=settings.SIMPLE_JWT['AUTH_COOKIE_SAMESITE'])
        return response
