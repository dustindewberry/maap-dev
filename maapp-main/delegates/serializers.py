from rest_framework import serializers

from delegates.models import ConferenceDelegate, Delegate


class DelegateUpdateSerializer(serializers.ModelSerializer):
    class Meta:
        model = Delegate
        fields = (
            "first_name",
            "last_name",
            "email",
            "title",
            "phone",
            "headshot_url",
            "is_active",
        )


class ConferenceDelegateUpdateSerializer(serializers.ModelSerializer):
    class Meta:
        model = ConferenceDelegate
        fields = (
            "status",
            "track",
            "max_meetings_override",
        )
