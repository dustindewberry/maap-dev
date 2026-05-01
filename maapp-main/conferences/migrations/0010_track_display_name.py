from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [
        ("conferences", "0009_conference_priority_question_map_and_more"),
    ]

    operations = [
        migrations.AddField(
            model_name="track",
            name="display_name",
            field=models.CharField(blank=True, default="", max_length=255),
        ),
    ]
