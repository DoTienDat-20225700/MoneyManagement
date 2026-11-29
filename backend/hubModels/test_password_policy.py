from django.contrib.auth.password_validation import validate_password
from django.contrib.auth.tokens import default_token_generator
from django.core.exceptions import ValidationError
from django.test import SimpleTestCase, TestCase
from django.utils.encoding import force_bytes
from django.utils.http import urlsafe_base64_encode
from rest_framework.test import APIClient

from hubModels.models import HubUser


class PasswordPolicyTests(SimpleTestCase):
    def test_requires_uppercase_lowercase_and_number(self):
        for password in ('mavirova482', 'MAVIROVA482', 'MavirovaNight'):
            with self.subTest(password=password), self.assertRaises(ValidationError):
                validate_password(password)

    def test_accepts_password_matching_personal_information(self):
        password = 'Zeravion482'
        user = HubUser(first_name=password, last_name=password,
                       email=f'{password}@example.com')
        validate_password(password, user)

    def test_symbols_are_optional_and_vietnamese_letters_count(self):
        for password in ('Mavirova482', 'Đỏtímsẫm482'):
            with self.subTest(password=password):
                validate_password(password)


class PasswordPolicyAPITests(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.user = HubUser.objects.create_user(
            'Zeravion482', 'Tester', 'policy@example.com', 'OriginalPass-482!')
        self.credentials = {
            'uid': urlsafe_base64_encode(force_bytes(self.user.pk)),
            'token': default_token_generator.make_token(self.user),
        }

    def test_registration_enforces_composition_and_allows_name_match(self):
        for index, password in enumerate(('mavirova482', 'MAVIROVA482', 'MavirovaNight')):
            email = f'rejected-{index}@example.com'
            response = self.client.post('/api/register/', {
                'firstName': 'Tester', 'lastName': 'User', 'email': email,
                'password': password,
            }, format='json')
            self.assertEqual(response.status_code, 400)
            self.assertFalse(HubUser.objects.filter(email=email).exists())
        response = self.client.post('/api/register/', {
            'firstName': 'Zeravion482', 'lastName': 'Zeravion482',
            'email': 'Zeravion482@example.com', 'password': 'Zeravion482',
        }, format='json')
        self.assertEqual(response.status_code, 201)

    def test_reset_keeps_link_valid_after_rejections_and_accepts_name_match(self):
        for password in ('mavirova482', 'MAVIROVA482', 'MavirovaNight', 'Abc1234', 'A' + 'b' * 127 + '1'):
            response = self.client.post('/api/password-reset/confirm/', {
                **self.credentials, 'password': password, 'confirm_password': password,
            }, format='json')
            self.assertEqual(response.status_code, 400)
        self.user.refresh_from_db()
        self.assertEqual(self.user.password_version, 0)
        self.assertTrue(default_token_generator.check_token(
            self.user, self.credentials['token']))
        response = self.client.post('/api/password-reset/confirm/', {
            **self.credentials, 'password': 'Zeravion482', 'confirm_password': 'Zeravion482',
        }, format='json')
        self.assertEqual(response.status_code, 200)
        self.user.refresh_from_db()
        self.assertTrue(self.user.check_password('Zeravion482'))
