from django.db import migrations, models
from django.db.models import OuterRef, Subquery
from django.utils import timezone


def mark_generated_occurrences(apps, schema_editor):
    Transaction = apps.get_model('hubModels', 'Transaction')
    TransactionRecurrency = apps.get_model('hubModels', 'TransactionRecurrency')
    # A future date can only come from a hand-edited occurrence; it must not pause the schedule.
    last_occurrence = Transaction.objects.filter(
        base_transaction=OuterRef('transaction'), date__lte=timezone.localdate(),
    ).order_by('-date').values('date')[:1]
    TransactionRecurrency.objects.update(generated_until=Subquery(last_occurrence))


class Migration(migrations.Migration):

    dependencies = [
        ('hubModels', '0023_invoice_and_credit_integrity'),
    ]

    operations = [
        migrations.AddField(
            model_name='transactionrecurrency',
            name='generated_until',
            field=models.DateField(blank=True, null=True),
        ),
        migrations.RunPython(mark_generated_occurrences, migrations.RunPython.noop),
    ]
