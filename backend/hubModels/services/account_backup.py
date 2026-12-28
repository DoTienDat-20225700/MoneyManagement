"""Portable account snapshots. Restore creates new wallets without replaying money movements."""
import json
import uuid

from django.core import serializers
from django.core.exceptions import ValidationError
from django.db import transaction
from django.db.models import OuterRef, Subquery
from django.utils import timezone

from hubModels.models import (
    HubUser, Wallet, CustomLabel, Transaction, TransactionRecurrency, SavingPlan,
    SavingPlanContribution, CategoryBudget, DebtLoan, DebtPayment, CreditCardDetails,
    TransferTransaction,
)

MODELS = (Wallet, CustomLabel, Transaction, TransactionRecurrency, SavingPlan,
          SavingPlanContribution, CategoryBudget, DebtLoan, DebtPayment,
          CreditCardDetails, TransferTransaction)
MODEL_MAP = {model._meta.label_lower: model for model in MODELS}


def export_account(user):
    records = []
    for model in MODELS:
        if model in (Wallet, SavingPlanContribution, TransferTransaction):
            rows = model.objects.filter(user=user)
        elif model is TransactionRecurrency:
            rows = model.objects.filter(transaction__wallet__user=user)
        elif model is DebtPayment:
            rows = model.objects.filter(debt__wallet__user=user)
        else:
            rows = model.objects.filter(wallet__user=user)
        serialized = json.loads(
            serializers.serialize('json', rows.order_by('pk')))
        for record in serialized:
            if 'user' in record['fields']:
                record['fields']['user'] = 'self'
        records.extend(serialized)
    return {
        'format': 'moneymanagement-account', 'version': 1,
        'exported_at': timezone.now().isoformat(),
        'preferences': {'monthly_cycle_start_day': user.monthly_cycle_start_day},
        'records': records,
    }


@transaction.atomic
def restore_account(user, payload):
    if (not isinstance(payload, dict) or payload.get('format') != 'moneymanagement-account'
            or payload.get('version') != 1):
        raise ValidationError(
            'Định dạng hoặc phiên bản bản sao lưu không được hỗ trợ.')
    records = payload.get('records')
    if not isinstance(records, list) or not records or len(records) > 50000:
        raise ValidationError('Bản sao lưu phải chứa từ 1 đến 50.000 bản ghi.')
    indexed = {}
    unmarked_schedules = []
    for record in records:
        if not isinstance(record, dict) or record.get('model') not in MODEL_MAP:
            raise ValidationError(
                'Bản sao lưu chứa loại dữ liệu không được phép.')
        model = MODEL_MAP[record['model']]
        pk = record.get('pk')
        fields = record.get('fields')
        if type(pk) is not int or pk <= 0 or not isinstance(fields, dict):
            raise ValidationError('Bản ghi không hợp lệ.')
        key = (model, pk)
        if key in indexed:
            raise ValidationError('Bản sao lưu chứa bản ghi trùng lặp.')
        # Version 1 exports made before invoice tracking and card routing.
        if model is Transaction:
            fields = {'invoice_fingerprint': '', **fields}
        if model is CreditCardDetails:
            fields = {'payment_wallet': None, **fields}
        if model is TransactionRecurrency and 'generated_until' not in fields:
            fields = {'generated_until': None, **fields}
            unmarked_schedules.append(key)
        expected = {
            field.name for field in model._meta.fields if not field.primary_key}
        if set(fields) != expected:
            raise ValidationError(
                'Cấu trúc bản ghi không khớp với phiên bản ứng dụng.')
        indexed[key] = fields
    if not any(model is Wallet for model, _ in indexed):
        raise ValidationError('Bản sao lưu không có ví.')

    # Per-account lock keeps snapshot restores and account deletion serialized.
    HubUser.objects.select_for_update().get(pk=user.pk)
    restored = {}
    deferred = []
    for model in MODELS:
        for (record_model, old_pk), fields in indexed.items():
            if record_model is not model:
                continue
            values = {}
            for field in model._meta.fields:
                if field.primary_key:
                    continue
                value = fields[field.name]
                if field.is_relation:
                    target = field.remote_field.model
                    if target is HubUser:
                        if value != 'self':
                            raise ValidationError(
                                'Tham chiếu tài khoản không hợp lệ.')
                        values[field.attname] = user.pk
                    elif value is None and field.null:
                        values[field.attname] = None
                    elif type(value) is not int or (target, value) not in indexed:
                        raise ValidationError(
                            'Tham chiếu nằm ngoài bản sao lưu.')
                    elif model is Transaction and field.name in ('base_transaction', 'recurrency'):
                        values[field.attname] = None
                        deferred.append(
                            ((model, old_pk), field, (target, value)))
                    elif (target, value) in restored:
                        values[field.attname] = restored[target, value].pk
                    else:
                        raise ValidationError(
                            'Thứ tự tham chiếu trong bản sao lưu không hợp lệ.')
                else:
                    converted = field.to_python(value)
                    if converted is None and not field.null:
                        raise ValidationError('Trường bắt buộc bị thiếu.')
                    field.run_validators(converted)
                    if field.choices and converted not in (None, ''):
                        field.validate(converted, None)
                    values[field.attname] = converted
            if model is SavingPlanContribution and values.get('idempotency_key'):
                values['idempotency_key'] = f'restored-{uuid.uuid4().hex}'
            if model is Wallet:
                suffix = f" (khôi phục {timezone.localtime():%d/%m %H:%M})"
                values['name'] = values['name'][:60 - len(suffix)] + suffix
            instance = model(**values)
            if model is Transaction:
                Transaction._parse_value(instance.value)
                if instance.type is not None:
                    Transaction._parse_type(instance.type)
                elif not instance.imported or instance.update_wallet:
                    raise ValidationError('Giao dịch thiếu loại thu/chi.')
            if model is TransactionRecurrency and instance.amount <= 0:
                raise ValidationError('Chu kỳ lặp phải là số dương.')
            if model in (SavingPlan, SavingPlanContribution, CategoryBudget, DebtPayment):
                SavingPlan._parse_amount(instance.amount)
            if model is DebtLoan:
                DebtLoan._parse_amount(
                    instance.principal_amount, 'principal_amount')
                if instance.due_date and instance.due_date < instance.start_date:
                    raise ValidationError('Ngày đến hạn không hợp lệ.')
                if instance.type == 'INSTALLMENT' and not (instance.installment_months and 1 <= instance.installment_months <= 120):
                    raise ValidationError('Thời hạn trả góp không hợp lệ.')
            if model is TransferTransaction:
                Transaction._parse_value(instance.amount)
                if instance.fee < 0 or instance.from_wallet_id == instance.to_wallet_id:
                    raise ValidationError('Chuyển tiền không hợp lệ.')
            if model is CreditCardDetails:
                Transaction._parse_value(instance.credit_limit)
                if instance.wallet.wallet_type != 'CREDIT' or not 0 <= instance.wallet.current_amount <= instance.credit_limit:
                    raise ValidationError('Hạn mức khả dụng của thẻ không hợp lệ.')
                if instance.payment_wallet_id and instance.payment_wallet.wallet_type == 'CREDIT':
                    raise ValidationError('Ví thanh toán sao kê phải là ví thường hoặc ví tiết kiệm.')
                if not (1 <= instance.statement_day <= 28 and 1 <= instance.payment_due_day <= 28):
                    raise ValidationError('Ngày sao kê không hợp lệ.')
            # raw=True preserves snapshot balances/timestamps and bypasses business
            # save hooks. Normal saves would apply transactions/contributions twice.
            instance.save_base(raw=True, force_insert=True)
            restored[model, old_pk] = instance

    for owner, field, target in deferred:
        instance = restored[owner]
        setattr(instance, field.attname, restored[target].pk)
        instance.save_base(raw=True, update_fields=[field.name])
    # Without a marker the job would bring back occurrences the user deleted.
    TransactionRecurrency.objects.filter(pk__in=[restored[key].pk for key in unmarked_schedules]).update(
        generated_until=Subquery(Transaction.objects.filter(
            base_transaction=OuterRef('transaction'), date__lte=timezone.localdate(),
        ).order_by('-date').values('date')[:1]))
    for instance in restored.values():
        if isinstance(instance, CategoryBudget) and instance.label.wallet_id != instance.wallet_id:
            raise ValidationError('Danh mục ngân sách không cùng ví.')
        if isinstance(instance, Transaction):
            if instance.label_id and instance.label.wallet_id != instance.wallet_id:
                raise ValidationError('Danh mục giao dịch không cùng ví.')
            if instance.base_transaction_id and instance.base_transaction.wallet_id != instance.wallet_id:
                raise ValidationError('Giao dịch định kỳ không cùng ví.')
            if instance.recurrency_id and instance.recurrency.transaction_id != instance.pk:
                raise ValidationError('Lịch định kỳ không khớp giao dịch gốc.')
    return {'wallets_restored': sum(model is Wallet for model, _ in restored),
            'records_restored': len(restored), 'preferences': payload.get('preferences', {})}
