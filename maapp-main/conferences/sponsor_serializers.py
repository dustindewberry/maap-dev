from rest_framework import serializers

from conferences.models import ConferenceSponsorship

from django.utils import timezone
from rest_framework import serializers

from conferences.models import Conference, ConferenceFAQ, MarketingMaterial

from delegates.models import ConferenceDelegate

from conferences.serializers import EventDelegateSerializer


class SponsorConferenceTrackSerializer(serializers.Serializer):
    id = serializers.UUIDField(source="track.id")
    name = serializers.CharField(source="track.name")
    display_name = serializers.CharField(source="track.display_name")
    resolved_display_name = serializers.CharField(source="track.resolved_display_name")
    order = serializers.IntegerField(source="track.order")
    sponsorship_level_name = serializers.CharField()
    status = serializers.CharField()


class SponsorEventListSerializer(serializers.ModelSerializer):
    conference_id = serializers.UUIDField(source="conference.id", read_only=True)
    conference_name = serializers.CharField(source="conference.name", read_only=True)
    conference_code = serializers.CharField(source="conference.code", read_only=True)
    conference_start_date = serializers.DateField(
        source="conference.start_date", read_only=True
    )
    conference_end_date = serializers.DateField(
        source="conference.end_date", read_only=True
    )
    conference_timezone = serializers.CharField(
        source="conference.timezone", read_only=True
    )
    conference_location = serializers.CharField(
        source="conference.location", read_only=True
    )
    conference_status = serializers.CharField(
        source="conference.status", read_only=True
    )

    sponsor_company_id = serializers.UUIDField(
        source="sponsor_company.id", read_only=True
    )
    sponsor_company_name = serializers.CharField(
        source="sponsor_company.company.name", read_only=True
    )

    sponsorship_level_code = serializers.CharField(
        source="sponsorship_level.code", read_only=True, allow_null=True
    )
    sponsorship_level_name_resolved = serializers.CharField(
        source="sponsorship_level.name", read_only=True, allow_null=True
    )
    can_open_event = serializers.SerializerMethodField()

    tracks = SponsorConferenceTrackSerializer(
        source="track_links", many=True, read_only=True
    )

    event_type = serializers.CharField(source="conference.event_type", read_only=True)

    class Meta:
        model = ConferenceSponsorship
        fields = [
            "id",
            "salesforce_id",
            "status",
            "is_paid_in_full",
            "max_meetings_override",
            "sponsorship_level_name",
            "sponsorship_level_code",
            "sponsorship_level_name_resolved",
            "can_open_event",
            "conference_id",
            "conference_name",
            "conference_code",
            "conference_start_date",
            "conference_end_date",
            "conference_timezone",
            "conference_location",
            "conference_status",
            "sponsor_company_id",
            "sponsor_company_name",
            "tracks",
            "event_type",
        ]

    def get_can_open_event(self, obj):
        return obj.status == ConferenceSponsorship.STATUS_ACTIVE and obj.is_paid_in_full


class SponsorConferenceFAQSerializer(serializers.ModelSerializer):
    class Meta:
        model = ConferenceFAQ
        fields = [
            "id",
            "question",
            "answer",
            "order",
        ]


class SponsorMarketingMaterialSerializer(serializers.ModelSerializer):
    class Meta:
        model = MarketingMaterial
        fields = [
            "id",
            "title",
            "material_type",
            "url",
            "order",
        ]


class SponsorTrackLinkDetailSerializer(serializers.Serializer):
    id = serializers.UUIDField()
    salesforce_id = serializers.CharField()
    sponsorship_level_name = serializers.CharField()
    status = serializers.CharField()
    track_id = serializers.UUIDField(source="track.id")
    track_name = serializers.CharField(source="track.name")
    display_name = serializers.CharField(source="track.display_name")
    resolved_display_name = serializers.CharField(source="track.resolved_display_name")
    track_display_name = serializers.CharField(source="track.display_name")
    track_resolved_display_name = serializers.CharField(
        source="track.resolved_display_name"
    )
    track_order = serializers.IntegerField(source="track.order")


class SponsorEventDetailSerializer(serializers.ModelSerializer):
    sponsorship = serializers.SerializerMethodField()
    faqs = SponsorConferenceFAQSerializer(many=True, read_only=True)
    marketing_materials = SponsorMarketingMaterialSerializer(many=True, read_only=True)

    ranking_status = serializers.SerializerMethodField()
    can_submit_ranking = serializers.SerializerMethodField()
    ranking_deadline_at = serializers.SerializerMethodField()

    scheduling = serializers.SerializerMethodField()

    priority_question_map = serializers.JSONField(read_only=True)

    event_type = serializers.CharField(read_only=True)

    class Meta:
        model = Conference
        fields = [
            "id",
            "salesforce_id",
            "name",
            "code",
            "start_date",
            "end_date",
            "timezone",
            "location",
            "status",
            "sponsorship",
            "ranking_status",
            "can_submit_ranking",
            "ranking_deadline_at",
            "scheduling",
            "faqs",
            "marketing_materials",
            "priority_question_map",
            "event_type",
        ]

    def get_sponsorship(self, obj):
        sponsorship = self.context.get("conference_sponsorship")
        if not sponsorship:
            return None

        ranking = getattr(sponsorship, "ranking_submission", None)

        return {
            "id": str(sponsorship.id),
            "salesforce_id": sponsorship.salesforce_id,
            "status": sponsorship.status,
            "is_paid_in_full": sponsorship.is_paid_in_full,
            "can_open_event": (
                sponsorship.status == ConferenceSponsorship.STATUS_ACTIVE
                and sponsorship.is_paid_in_full
            ),
            "max_meetings_override": sponsorship.max_meetings_override,
            "sponsorship_level_name": sponsorship.sponsorship_level_name,
            "sponsorship_level": (
                {
                    "id": str(sponsorship.sponsorship_level.id),
                    "code": sponsorship.sponsorship_level.code,
                    "name": sponsorship.sponsorship_level.name,
                    "priority": sponsorship.sponsorship_level.priority,
                }
                if sponsorship.sponsorship_level
                else None
            ),
            "sponsor_company": {
                "id": str(sponsorship.sponsor_company.id),
                "company_id": str(sponsorship.sponsor_company.company.id),
                "company_name": sponsorship.sponsor_company.company.name,
            },
            "tracks": SponsorTrackLinkDetailSerializer(
                sponsorship.track_links.all(), many=True
            ).data,
            "ranking_submission_id": str(ranking.id) if ranking else None,
        }

    def get_ranking_status(self, obj):
        sponsorship = self.context.get("conference_sponsorship")
        if not sponsorship:
            return None

        ranking = getattr(sponsorship, "ranking_submission", None)
        if not ranking:
            return None
        return ranking.status

    def get_can_submit_ranking(self, obj):
        return self.context.get("can_submit_ranking", False)

    def get_ranking_deadline_at(self, obj):
        settings = getattr(obj, "scheduling_settings", None)
        if not settings:
            return None
        return settings.ranking_deadline_at

    def get_scheduling(self, obj):
        settings = getattr(obj, "scheduling_settings", None)
        if not settings:
            return None

        return {
            "meeting_day_start": settings.meeting_day_start,
            "meeting_day_end": settings.meeting_day_end,
            "meeting_length_minutes": settings.meeting_length_minutes,
            "timezone": settings.timezone or obj.timezone,
            "two_day_time_option": settings.two_day_time_option,
            "default_max_meetings_per_sponsor": settings.default_max_meetings_per_sponsor,
            "default_max_meetings_per_delegate": settings.default_max_meetings_per_delegate,
            "ranking_deadline_at": settings.ranking_deadline_at,
        }
