from django.db import migrations, models
import django.utils.timezone


class Migration(migrations.Migration):
    dependencies = [('hubModels', '0019_scheduledjoblog_wallet_name_wallet_wallet_type_and_more')]

    operations = [
        migrations.AddField(
            model_name='hubuser', name='password_version',
            field=models.PositiveIntegerField(default=0, editable=False),
        ),
        migrations.CreateModel(
            name='PasswordResetRateLimit',
            fields=[
                ('key', models.CharField(max_length=64, primary_key=True, serialize=False)),
                ('count', models.PositiveIntegerField(default=0)),
                ('window_start', models.DateTimeField(default=django.utils.timezone.now, db_index=True)),
            ],
        ),
    ]
