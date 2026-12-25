from datetime import datetime, timedelta
from concurrent.futures import ThreadPoolExecutor
import threading
import unittest
from unittest.mock import patch
from urllib.parse import parse_qs, urlsplit

from django.conf import settings
from django.contrib.auth.tokens import default_token_generator
from django.core import mail
from django.db import connection, connections
from django.test import TestCase, TransactionTestCase, override_settings
from django.utils import timezone
from django.utils.encoding import force_bytes
from django.utils.http import urlsafe_base64_encode
from rest_framework.test import APIClient
from rest_framework_simplejwt.tokens import RefreshToken
from rest_framework_simplejwt.token_blacklist.models import BlacklistedToken, OutstandingToken

from hubModels.models import HubUser, PasswordResetRateLimit


@override_settings(
    EMAIL_BACKEND='django.core.mail.backends.locmem.EmailBackend',
    FRONTEND_URL='https://money.example', PASSWORD_RESET_TIMEOUT=1800,
)
class PasswordResetTestCase(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.user = HubUser.objects.create_user(
            first_name='Recovery', last_name='Test', email='recovery@example.com', password='OriginalPass-2026!',
        )
        self.credentials = {
            'uid': urlsafe_base64_encode(force_bytes(self.user.pk)),
            'token': default_token_generator.make_token(self.user),
        }

    def request_reset(self, email=None, **extra):
        return self.client.post('/api/password-reset/', {
            'email': email or self.user.email, **extra,
        }, format='json')

    def confirm(self, **extra):
        return self.client.post('/api/password-reset/confirm/', {
            **self.credentials, 'password': 'NewPrivatePass-482!', 'confirm_password': 'NewPrivatePass-482!', **extra,
        }, format='json')

    def test_public_request_sends_multipart_email_with_configured_frontend(self):
        self.client.credentials(HTTP_AUTHORIZATION='Bearer invalid-or-expired')
        response = self.request_reset('  RECOVERY@example.com  ', HTTP_HOST='attacker.example')
        self.assertEqual(response.status_code, 202)
        self.assertEqual(response.data['expires_in'], 1800)
        self.assertEqual(len(mail.outbox), 1)
        message = mail.outbox[0]
        self.assertEqual(message.to, [self.user.email])
        self.assertEqual(message.alternatives[0][1], 'text/html')
        self.assertIn('src="cid:moneymanager-logo"', message.alternatives[0][0])
        parts = list(message.message().walk())
        logo = next(part for part in parts if part.get_content_type() == 'image/png')
        self.assertEqual(logo['Content-ID'], '<moneymanager-logo>')
        self.assertEqual(logo.get_content_disposition(), 'inline')
        self.assertTrue(logo.get_payload(decode=True).startswith(b'\x89PNG\r\n\x1a\n'))
        self.assertEqual(message.message().get_content_type(), 'multipart/related')
        reset_url = next(line for line in message.body.splitlines() if line.startswith('https://'))
        self.assertNotIn('&amp;', reset_url)
        parts = urlsplit(reset_url)
        self.assertEqual(parts.netloc, 'money.example')
        self.assertEqual(parts.path, '/auth/reset-password')
        self.assertEqual(parts.query, '')
        params = parse_qs(parts.fragment)
        self.assertEqual(params['uid'], [self.credentials['uid']])
        self.assertTrue(default_token_generator.check_token(self.user, params['token'][0]))

    def test_request_has_same_response_for_missing_inactive_and_unusable_accounts(self):
        expected = self.request_reset().data
        inactive = HubUser.objects.create_user(first_name='Inactive', last_name='Test', email='inactive@example.com', password='OriginalPass-2026!', is_active=False)
        unusable = HubUser.objects.create_user(first_name='Unusable', last_name='Test', email='unusable@example.com', password=None)
        for email in ('missing@example.com', inactive.email, unusable.email):
            response = self.request_reset(email)
            self.assertEqual(response.status_code, 202)
            self.assertEqual(response.data, expected)
        self.assertEqual(len(mail.outbox), 1)

    def test_smtp_failure_does_not_leak_account_or_credentials(self):
        with patch('hubAPI.password_reset.EmailMultiAlternatives.send', side_effect=OSError('private SMTP failure')):
            with self.assertLogs('hubAPI.password_reset', level='ERROR') as logs:
                response = self.request_reset()
        self.assertEqual(response.status_code, 202)
        self.assertNotIn(self.user.email, str(logs.output))
        self.assertNotIn('private SMTP failure', str(logs.output))

    def test_email_and_validator_messages_follow_requested_language(self):
        self.request_reset(language='en')
        self.assertIn('Reset your MoneyManager password', mail.outbox[0].subject)
        response = self.confirm(password='short', confirm_password='short', language='en')
        self.assertEqual(response.data['code'], 'invalid_password')
        self.assertTrue(any('too short' in message for message in response.data['password']))

    def test_validate_does_not_consume_link_and_confirm_changes_password_once(self):
        for _ in range(2):
            self.assertEqual(self.client.post('/api/password-reset/validate/', self.credentials).status_code, 200)
        response = self.confirm()
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.cookies[settings.SIMPLE_JWT['AUTH_COOKIE']]['max-age'], 0)
        self.user.refresh_from_db()
        self.assertTrue(self.user.check_password('NewPrivatePass-482!'))
        self.assertFalse(self.user.check_password('OriginalPass-2026!'))
        self.assertEqual(self.user.password_version, 1)
        self.assertEqual(self.confirm().data['code'], 'invalid_reset_link')
        self.assertEqual(self.client.post('/api/password-reset/validate/', self.credentials).status_code, 400)

    def test_invalid_expired_and_inactive_links_cannot_change_password(self):
        old = datetime.now() - timedelta(seconds=1801)
        with patch.object(default_token_generator, '_now', return_value=old):
            expired = default_token_generator.make_token(self.user)
        for changes in ({'uid': 'bad-uid'}, {'uid': '////'}, {'token': 'bad-token'}, {'token': expired}):
            response = self.confirm(**changes)
            self.assertEqual(response.status_code, 400)
            self.assertEqual(response.data['code'], 'invalid_reset_link')
        self.user.is_active = False
        self.user.save(update_fields=['is_active'])
        self.assertEqual(self.confirm().data['code'], 'invalid_reset_link')
        self.user.refresh_from_db()
        self.assertTrue(self.user.check_password('OriginalPass-2026!'))

    def test_rejects_mismatch_and_weak_password_without_consuming_token(self):
        self.assertEqual(self.confirm(confirm_password='different').data['code'], 'password_mismatch')
        for password in ('short', '1234567890', 'password', 'recovery@example.com'):
            response = self.confirm(password=password, confirm_password=password)
            self.assertEqual(response.status_code, 400)
            self.assertEqual(response.data['code'], 'invalid_password')
        self.assertEqual(self.confirm().status_code, 200)

    def test_reset_revokes_all_sessions_including_rotated_tokens_not_in_outstanding_table(self):
        first = RefreshToken.for_user(self.user)
        second = RefreshToken.for_user(self.user)
        login = self.client.post('/api/token/', {'email': self.user.email, 'password': 'OriginalPass-2026!'})
        self.assertEqual(login.status_code, 200)
        rotated = self.client.post('/api/token/refresh/')
        self.assertEqual(rotated.status_code, 200)
        rotated_token = rotated.cookies['refresh_token'].value
        # SimpleJWT versions may not persist a rotated token. Exercise that case explicitly.
        OutstandingToken.objects.filter(jti=RefreshToken(rotated_token)['jti']).delete()
        self.assertEqual(self.confirm().status_code, 200)
        for token in (str(first), str(second), rotated_token):
            self.client.cookies['refresh_token'] = token
            self.assertIn(self.client.post('/api/token/refresh/').status_code, (401, 403))
        self.assertTrue(BlacklistedToken.objects.filter(token__jti=first['jti']).exists())
        old_login = self.client.post('/api/token/', {'email': self.user.email, 'password': 'OriginalPass-2026!'})
        self.assertEqual(old_login.status_code, 401)
        new_login = self.client.post('/api/token/', {'email': self.user.email, 'password': 'NewPrivatePass-482!'})
        self.assertEqual(new_login.status_code, 200)
        self.assertEqual(RefreshToken(new_login.cookies['refresh_token'].value)['password_version'], 1)
        self.assertEqual(self.client.post('/api/token/refresh/').status_code, 200)

    def test_legacy_refresh_remains_valid_before_reset_and_is_rejected_after_reset(self):
        legacy = RefreshToken.for_user(self.user)
        self.assertNotIn('password_version', legacy)
        self.client.cookies['refresh_token'] = str(legacy)
        response = self.client.post('/api/token/refresh/')
        self.assertEqual(response.status_code, 200)
        rotated = response.cookies['refresh_token'].value
        OutstandingToken.objects.filter(jti=RefreshToken(rotated)['jti']).delete()
        self.assertEqual(self.confirm().status_code, 200)
        self.client.cookies['refresh_token'] = rotated
        self.assertEqual(self.client.post('/api/token/refresh/').status_code, 403)

    @override_settings(PASSWORD_RESET_REQUEST_LIMIT=2, PASSWORD_RESET_EMAIL_LIMIT=10)
    def test_ip_limit_ignores_untrusted_forwarded_headers_and_expires(self):
        self.assertEqual(self.request_reset(HTTP_X_FORWARDED_FOR='1.1.1.1').status_code, 202)
        self.assertEqual(self.request_reset(HTTP_X_FORWARDED_FOR='2.2.2.2').status_code, 202)
        response = self.request_reset(HTTP_X_FORWARDED_FOR='3.3.3.3')
        self.assertEqual(response.status_code, 429)
        self.assertIn('Retry-After', response)
        PasswordResetRateLimit.objects.update(window_start=timezone.now() - timedelta(hours=2))
        self.assertEqual(self.request_reset().status_code, 202)

    @override_settings(PASSWORD_RESET_EMAIL_LIMIT=2)
    def test_email_limit_is_case_insensitive_across_ips_and_does_not_store_pii(self):
        self.assertEqual(self.request_reset().status_code, 202)
        self.assertEqual(self.request_reset('RECOVERY@EXAMPLE.COM', REMOTE_ADDR='127.0.0.2').status_code, 202)
        self.assertEqual(self.request_reset(REMOTE_ADDR='127.0.0.3').status_code, 429)
        self.assertTrue(all(len(key) == 64 and '@' not in key for key in PasswordResetRateLimit.objects.values_list('key', flat=True)))

    @override_settings(PASSWORD_RESET_CONFIRM_LIMIT=2)
    def test_validation_and_confirmation_share_ip_limit(self):
        for _ in range(2):
            self.client.post('/api/password-reset/validate/', self.credentials)
        self.assertEqual(self.confirm().status_code, 429)

    @override_settings(LOGIN_FAILURE_LIMIT=2)
    def test_failed_logins_are_limited_per_email_and_ip_and_reset_on_success(self):
        def login(password, email='recovery@example.com', **extra):
            return self.client.post('/api/token/', {'email': email, 'password': password}, **extra)
        for _ in range(3):
            self.assertEqual(login('wrong').status_code, 401)
            self.assertEqual(login('OriginalPass-2026!').status_code, 200)
        self.assertEqual(login('wrong').status_code, 401)
        self.assertEqual(login('wrong', 'RECOVERY@example.com').status_code, 401)
        blocked = login('OriginalPass-2026!')
        self.assertEqual(blocked.status_code, 429)
        self.assertLessEqual(int(blocked['Retry-After']), 900)
        self.assertEqual(login('OriginalPass-2026!', REMOTE_ADDR='127.0.0.9').status_code, 200)
        PasswordResetRateLimit.objects.update(window_start=timezone.now() - timedelta(minutes=16))
        self.assertEqual(login('OriginalPass-2026!').status_code, 200)

    def test_invalid_payloads_return_400(self):
        for payload in ({}, {'email': 'bad'}, [], {'email': 'a@example.com', 'language': 'unknown'}):
            self.assertEqual(self.client.post('/api/password-reset/', payload, format='json').status_code, 400)
        for payload in ({}, {'uid': 'bad', 'token': 'x' * 129}):
            self.assertEqual(self.client.post('/api/password-reset/confirm/', payload, format='json').status_code, 400)


@unittest.skipUnless(connection.vendor == 'postgresql', 'Requires PostgreSQL row locks.')
@override_settings(EMAIL_BACKEND='django.core.mail.backends.locmem.EmailBackend', FRONTEND_URL='https://money.example')
class PasswordResetConcurrencyTestCase(TransactionTestCase):
    def setUp(self):
        self.user = HubUser.objects.create_user(
            first_name='Concurrent', last_name='Recovery', email='concurrent@example.com', password='OriginalPass-2026!',
        )
        self.data = {
            'uid': urlsafe_base64_encode(force_bytes(self.user.pk)),
            'token': default_token_generator.make_token(self.user),
            'password': 'NewPrivatePass-482!', 'confirm_password': 'NewPrivatePass-482!',
        }

    def parallel(self, operations):
        barrier = threading.Barrier(len(operations))

        def worker(operation):
            connections.close_all()
            try:
                barrier.wait(timeout=5)
                return operation(APIClient())
            finally:
                connections.close_all()

        with ThreadPoolExecutor(max_workers=len(operations)) as pool:
            futures = [pool.submit(worker, operation) for operation in operations]
            return [future.result(timeout=15) for future in futures]

    def test_two_confirmations_cannot_consume_the_same_link(self):
        def confirm(client):
            return client.post('/api/password-reset/confirm/', self.data, format='json').status_code

        statuses = self.parallel([confirm, confirm])
        self.assertEqual(sorted(statuses), [200, 400])
        self.user.refresh_from_db()
        self.assertEqual(self.user.password_version, 1)

    def test_refresh_racing_with_reset_cannot_leave_a_usable_old_session(self):
        old = str(RefreshToken.for_user(self.user))

        def refresh(client):
            client.cookies['refresh_token'] = old
            response = client.post('/api/token/refresh/')
            return response.status_code, response.cookies.get('refresh_token')

        def confirm(client):
            response = client.post('/api/password-reset/confirm/', self.data, format='json')
            return response.status_code, None

        refreshed, confirmed = self.parallel([refresh, confirm])
        self.assertEqual(confirmed[0], 200)
        self.assertIn(refreshed[0], (200, 401, 403))
        client = APIClient()
        client.cookies['refresh_token'] = refreshed[1].value if refreshed[1] else old
        self.assertIn(client.post('/api/token/refresh/').status_code, (401, 403))

    @override_settings(PASSWORD_RESET_REQUEST_LIMIT=2, PASSWORD_RESET_EMAIL_LIMIT=10)
    def test_shared_throttle_does_not_overshoot_during_a_burst(self):
        def request(client):
            return client.post('/api/password-reset/', {'email': self.user.email}, format='json').status_code

        statuses = self.parallel([request] * 5)
        self.assertEqual(sorted(statuses), [202, 202, 429, 429, 429])
