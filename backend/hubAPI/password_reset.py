import logging
import math
import re
from email.mime.image import MIMEImage
from pathlib import Path
from datetime import timedelta
from urllib.parse import urlencode, urlsplit

from django.conf import settings
from django.contrib.auth.password_validation import validate_password
from django.contrib.auth.tokens import default_token_generator
from django.core.exceptions import ImproperlyConfigured, ValidationError
from django.core.mail import EmailMultiAlternatives
from django.db import transaction
from django.template.loader import render_to_string
from django.utils import timezone, translation
from django.utils.crypto import salted_hmac
from django.utils.encoding import force_bytes, force_str
from django.utils.http import urlsafe_base64_decode, urlsafe_base64_encode
from rest_framework import serializers
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.throttling import BaseThrottle
from rest_framework.views import APIView
from rest_framework_simplejwt.token_blacklist.models import BlacklistedToken, OutstandingToken

from hubModels.models import HubUser, PasswordResetRateLimit


logger = logging.getLogger(__name__)


class RecoveryThrottle(BaseThrottle):
    scope = 'request'
    setting = 'PASSWORD_RESET_REQUEST_LIMIT'
    window = 3600

    def allow_request(self, request, view):
        identity = self.get_ident(request)
        if self.scope in ('email', 'login'):
            if not isinstance(request.data, dict):
                return True
            email = request.data.get('email')
            if not isinstance(email, str) or not email.strip():
                return True
            email = email.strip().casefold()
            identity = f'{identity}:{email}' if self.scope == 'login' else email
        self.key = key = salted_hmac('password-recovery-throttle', f'{self.scope}:{identity}', algorithm='sha256').hexdigest()
        now = timezone.now()
        # Bound retained throttle data; no raw identifiers or reset tokens are stored.
        expired = PasswordResetRateLimit.objects.filter(window_start__lt=now - timedelta(days=1))
        expired.filter(key__in=list(expired.values_list('key', flat=True)[:100])).delete()
        with transaction.atomic():
            bucket, _ = PasswordResetRateLimit.objects.select_for_update().get_or_create(key=key)
            elapsed = (now - bucket.window_start).total_seconds()
            if elapsed >= self.window:
                bucket.count = 0
                bucket.window_start = now
            self.remaining_wait = max(1, math.ceil(self.window - max(elapsed, 0)))
            if bucket.count >= getattr(settings, self.setting):
                return False
            bucket.count += 1
            bucket.save(update_fields=['count', 'window_start'])
        return True

    def wait(self):
        return self.remaining_wait


class RecoveryEmailThrottle(RecoveryThrottle):
    scope = 'email'
    setting = 'PASSWORD_RESET_EMAIL_LIMIT'


class RecoveryConfirmThrottle(RecoveryThrottle):
    scope = 'confirm'
    setting = 'PASSWORD_RESET_CONFIRM_LIMIT'


class LoginThrottle(RecoveryThrottle):
    """Limits failed logins per email and client; a successful login clears the count."""
    scope = 'login'
    setting = 'LOGIN_FAILURE_LIMIT'
    window = 900

    def allow_request(self, request, view):
        view.login_throttle = self
        return super().allow_request(request, view)

    def clear(self):
        PasswordResetRateLimit.objects.filter(key=self.key).delete()


class ResetRequestSerializer(serializers.Serializer):
    email = serializers.EmailField(max_length=254)
    language = serializers.ChoiceField(choices=['vi', 'en'], default='vi')


class ResetTokenSerializer(serializers.Serializer):
    uid = serializers.CharField(max_length=128)
    token = serializers.CharField(max_length=128)


class ResetConfirmSerializer(ResetTokenSerializer):
    password = serializers.CharField(trim_whitespace=False, write_only=True, max_length=128)
    confirm_password = serializers.CharField(trim_whitespace=False, write_only=True, max_length=128)
    language = serializers.ChoiceField(choices=['vi', 'en'], default='vi')


def reset_user(uid):
    try:
        return HubUser.objects.get(pk=force_str(urlsafe_base64_decode(uid)), is_active=True)
    except (TypeError, ValueError, OverflowError, UnicodeDecodeError, ValidationError, HubUser.DoesNotExist):
        return None


def valid_token(user, token):
    return bool(user and user.is_active and user.has_usable_password() and default_token_generator.check_token(user, token))


def invalid_link_response():
    return Response({'code': 'invalid_reset_link'}, status=400)


class RecoveryAPIView(APIView):
    authentication_classes = ()
    permission_classes = (AllowAny,)


class PasswordResetRequestView(RecoveryAPIView):
    serializer_class = ResetRequestSerializer
    throttle_classes = (RecoveryThrottle, RecoveryEmailThrottle)

    def post(self, request):
        serializer = ResetRequestSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        frontend = settings.FRONTEND_URL.rstrip('/')
        parsed = urlsplit(frontend)
        if parsed.scheme not in ('http', 'https') or not parsed.netloc or parsed.query or parsed.fragment:
            raise ImproperlyConfigured('FRONTEND_URL must be an absolute frontend URL without query or fragment.')
        language = serializer.validated_data['language']
        users = HubUser.objects.filter(email__iexact=serializer.validated_data['email'], is_active=True)
        for user in users:
            if not user.has_usable_password():
                continue
            # A fragment keeps credentials out of HTTP access logs and referrer URLs.
            query = urlencode({
                'uid': urlsafe_base64_encode(force_bytes(user.pk)),
                'token': default_token_generator.make_token(user),
            })
            context = {
                'language': language,
                'reset_url': f'{frontend}/auth/reset-password#{query}',
                'minutes': math.ceil(settings.PASSWORD_RESET_TIMEOUT / 60),
            }
            message = EmailMultiAlternatives(
                subject='Reset your MoneyManager password' if language == 'en' else 'Đặt lại mật khẩu MoneyManager',
                body=render_to_string('password_reset/email.txt', context),
                from_email=settings.DEFAULT_FROM_EMAIL, to=[user.email],
            )
            message.attach_alternative(render_to_string('password_reset/email.html', context), 'text/html')
            message.mixed_subtype = 'related'
            logo = MIMEImage((Path(__file__).parent / 'templates' / 'password_reset' / 'logo.png').read_bytes(), _subtype='png')
            logo.add_header('Content-ID', '<moneymanager-logo>')
            logo.add_header('Content-Disposition', 'inline', filename='logo.png')
            message.attach(logo)
            try:
                message.send()
            except Exception as exc:
                # Do not leak account existence, addresses or token-bearing email bodies.
                # Only the error type and the SMTP reply are logged, with addresses masked.
                reply = getattr(exc, 'smtp_error', b'')
                if isinstance(reply, bytes):
                    reply = reply.decode('utf-8', 'replace')
                logger.error(
                    'Password recovery email delivery failed; check SMTP configuration. (%s %s %s)',
                    type(exc).__name__, getattr(exc, 'smtp_code', ''),
                    re.sub(r'\S+@\S+', '[email]', str(reply))[:200],
                )
        return Response({'code': 'password_reset_requested', 'expires_in': settings.PASSWORD_RESET_TIMEOUT}, status=202)


class PasswordResetValidateView(RecoveryAPIView):
    serializer_class = ResetTokenSerializer
    throttle_classes = (RecoveryConfirmThrottle,)

    def post(self, request):
        serializer = ResetTokenSerializer(data=request.data)
        if not serializer.is_valid():
            return invalid_link_response()
        data = serializer.validated_data
        if not valid_token(reset_user(data['uid']), data['token']):
            return invalid_link_response()
        return Response({'code': 'valid_reset_link'})


class PasswordResetConfirmView(RecoveryAPIView):
    serializer_class = ResetConfirmSerializer
    throttle_classes = (RecoveryConfirmThrottle,)

    def post(self, request):
        serializer = ResetConfirmSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        with transaction.atomic():
            user = reset_user(data['uid'])
            if user:
                user = HubUser.objects.select_for_update().filter(pk=user.pk).first()
            if not valid_token(user, data['token']):
                return invalid_link_response()
            if data['password'] != data['confirm_password']:
                return Response({'code': 'password_mismatch'}, status=400)
            try:
                with translation.override(data['language']):
                    validate_password(data['password'], user)
            except ValidationError as error:
                return Response({'code': 'invalid_password', 'password': error.messages}, status=400)
            user.set_password(data['password'])
            user.password_version += 1
            user.save(update_fields=['password', 'password_version'])
            outstanding = OutstandingToken.objects.filter(user=user, expires_at__gt=timezone.now())
            BlacklistedToken.objects.bulk_create(
                [BlacklistedToken(token=token) for token in outstanding], ignore_conflicts=True,
            )
        response = Response({'code': 'password_reset_complete'})
        response.delete_cookie(
            settings.SIMPLE_JWT['AUTH_COOKIE'], path=settings.SIMPLE_JWT['AUTH_COOKIE_PATH'],
            domain=settings.SIMPLE_JWT['AUTH_COOKIE_DOMAIN'], samesite=settings.SIMPLE_JWT['AUTH_COOKIE_SAMESITE'],
        )
        return response
