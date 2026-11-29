from unicodedata import category

from django.core.exceptions import ValidationError
from django.utils.translation import get_language


class PasswordCompositionValidator:
    def validate(self, password, user=None):
        has_uppercase = any(category(character) ==
                            'Lu' for character in password)
        has_lowercase = any(category(character) ==
                            'Ll' for character in password)
        has_digit = any('0' <= character <= '9' for character in password)
        if not (has_uppercase and has_lowercase and has_digit):
            raise ValidationError(self.get_help_text(),
                                  code='password_composition')

    def get_help_text(self):
        if (get_language() or '').startswith('vi'):
            return 'Mật khẩu phải có ít nhất một chữ hoa, một chữ thường và một chữ số (0–9).'
        return 'Your password must contain at least one uppercase letter, one lowercase letter and one digit (0–9).'
