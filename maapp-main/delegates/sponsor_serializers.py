from conferences.serializers import EventDelegateSerializer
from rest_framework import serializers


class SponsorConferenceDelegateListSerializer(EventDelegateSerializer):
    """
    Sponsor delegates use the same payload shape as admin delegates.
    """

    conference_status = serializers.CharField(source="status", read_only=True)
    status = serializers.CharField(read_only=True)
    full_name = serializers.CharField(source="delegate.full_name", read_only=True)
    company_id = serializers.UUIDField(source="delegate.company.id", read_only=True)
    company_name = serializers.CharField(source="delegate.company.name", read_only=True)
    track_id = serializers.UUIDField(source="track.id", read_only=True, allow_null=True)
    track_name = serializers.CharField(
        source="track.name", read_only=True, allow_null=True
    )
    has_profile = serializers.SerializerMethodField()
    is_track_match = serializers.SerializerMethodField()

    class Meta(EventDelegateSerializer.Meta):
        fields = EventDelegateSerializer.Meta.fields + (
            "status",
            "full_name",
            "company_id",
            "company_name",
            "track_id",
            "track_name",
            "has_profile",
            "is_track_match",
        )

    def get_has_profile(self, obj):
        return hasattr(obj.delegate, "profile")

    def get_is_track_match(self, obj):
        annotated_value = getattr(obj, "is_track_match", None)
        if annotated_value is not None:
            return bool(annotated_value)

        sponsor_track_ids = self.context.get("sponsor_track_ids", set())
        return bool(obj.track_id and obj.track_id in sponsor_track_ids)


class SponsorConferenceDelegateDetailSerializer(EventDelegateSerializer):
    """
    Sponsor delegate detail uses the same payload shape as admin delegates.
    """

    conference_status = serializers.CharField(source="status", read_only=True)
    status = serializers.CharField(read_only=True)
    full_name = serializers.CharField(source="delegate.full_name", read_only=True)
    company_id = serializers.UUIDField(source="delegate.company.id", read_only=True)
    company_name = serializers.CharField(source="delegate.company.name", read_only=True)
    track_id = serializers.UUIDField(source="track.id", read_only=True, allow_null=True)
    track_name = serializers.CharField(
        source="track.name", read_only=True, allow_null=True
    )
    has_profile = serializers.SerializerMethodField()
    is_track_match = serializers.SerializerMethodField()

    class Meta(EventDelegateSerializer.Meta):
        fields = EventDelegateSerializer.Meta.fields + (
            "status",
            "full_name",
            "company_id",
            "company_name",
            "track_id",
            "track_name",
            "has_profile",
            "is_track_match",
        )

    def get_has_profile(self, obj):
        return hasattr(obj.delegate, "profile")

    def get_is_track_match(self, obj):
        annotated_value = getattr(obj, "is_track_match", None)
        if annotated_value is not None:
            return bool(annotated_value)

        sponsor_track_ids = self.context.get("sponsor_track_ids", set())
        return bool(obj.track_id and obj.track_id in sponsor_track_ids)
