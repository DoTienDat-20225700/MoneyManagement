from django.contrib.auth.base_user import BaseUserManager
from django.apps import apps

from django.db import models
from django.db.models import Sum, F


class HubUserManager(BaseUserManager):
    use_in_migrations = True

    def _create_user(self, first_name, last_name, email, password, **extra_fields):
        """
        Creates and saves a User with the given email and password.
        """
        if not email:
            raise ValueError('The given email must be set')
        email = self.normalize_email(email)

        from django.db import transaction as db_transaction
        with db_transaction.atomic():
            user = self.model(email=email, first_name=first_name,
                              last_name=last_name, **extra_fields)
            user.set_password(password)
            user.save(using=self._db)

            # Creation of a related wallet for the created user
            wallet_model = apps.get_model('hubModels', 'Wallet')

            wallet = wallet_model.objects.create(
                user_id=user.pk,
                current_amount=0
            )
            wallet.save()

            return user

    def create_user(self, first_name, last_name, email, password=None, **extra_fields):
        extra_fields.setdefault('is_superuser', False)
        return self._create_user(first_name, last_name, email, password, **extra_fields)

    def create_superuser(self, first_name, last_name, email, password, **extra_fields):
        extra_fields.setdefault('is_superuser', True)
        extra_fields.setdefault('is_staff', True)

        if extra_fields.get('is_superuser') is not True:
            raise ValueError('Superuser must have is_superuser=True.')

        return self._create_user(first_name, last_name, email, password, **extra_fields)


class TransactionsQueryset(models.QuerySet):

    def expenses(self):
        return self.filter(type="EXPENSE", is_transfer=False)

    def earnings(self):
        return self.filter(type="EARNING", is_transfer=False)

    def values_labels(self):
        return self.filter(label__isnull=False).values(label_name=F("label__name"), label_color=F("label__color"))

    def annotate_values(self):
        return self.annotate(value=Sum('value')).order_by()

    def group_by_labels(self):
        labeled = list(self.values_labels().annotate_values())
        unlabeled_sum = self.filter(label__isnull=True).aggregate(Sum('value')).get('value__sum')
        if unlabeled_sum and unlabeled_sum > 0:
            labeled.append({
                'label_name': 'Chưa phân loại',
                'label_color': '#6c757d',
                'value': unlabeled_sum
            })
        return labeled


class TransactionsManager(models.Manager):

    def get_queryset(self):
        return TransactionsQueryset(self.model, using=self._db)
