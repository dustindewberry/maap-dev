from django.db.models.signals import post_save
from django.dispatch import receiver

from conferences.models import Conference, ConferenceSchedulingSettings


@receiver(post_save, sender=Conference)
def ensure_scheduling_settings(sender, instance, created, **kwargs):
    if created:
        ConferenceSchedulingSettings.objects.get_or_create(
            conference=instance,
            defaults={"timezone": instance.timezone or "UTC"},
        )
