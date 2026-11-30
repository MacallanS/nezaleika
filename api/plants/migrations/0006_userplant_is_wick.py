from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('plants', '0004_userplant_season_days'),
    ]

    operations = [
        migrations.AddField(
            model_name='userplant',
            name='is_wick',
            field=models.BooleanField(
                default=False,
                help_text='Фитильный полив: напоминаем залить резервуар, не полить грунт',
            ),
        ),
    ]
