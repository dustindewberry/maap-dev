from rest_framework import serializers

from conferences.models import (
    Conference,
    ConferenceSchedulingSettings,
    ConferenceSponsorship,
    SponsorshipLevel,
    Track,
)
from companies.models import Company, SponsorCompany
from delegates.models import ConferenceDelegate, Delegate, NAWInformation
from meetings.models import RankingItem, RankingSubmission


class CompanySerializer(serializers.ModelSerializer):
    class Meta:
        model = Company
        fields = ("id", "name", "company_type")


class SponsorCompanySerializer(serializers.ModelSerializer):
    company = CompanySerializer(read_only=True)

    class Meta:
        model = SponsorCompany
        fields = ("id", "company")


class SponsorshipLevelSerializer(serializers.ModelSerializer):
    class Meta:
        model = SponsorshipLevel
        fields = ("id", "code", "name", "priority")


class ConferenceSponsorshipSerializer(serializers.ModelSerializer):
    sponsor_company = SponsorCompanySerializer(read_only=True)
    sponsorship_level = SponsorshipLevelSerializer(read_only=True)
    tracks = serializers.SerializerMethodField()

    class Meta:
        model = ConferenceSponsorship
        fields = (
            "id",
            "status",
            "is_paid_in_full",
            "max_meetings_override",
            "sponsorship_level_name",
            "sponsorship_level",
            "sponsor_company",
            "tracks",
        )

    def get_tracks(self, obj):
        return [track_link.track.name for track_link in obj.track_links.all()]


class ConferenceSponsorshipUpdateSerializer(serializers.ModelSerializer):
    class Meta:
        model = ConferenceSponsorship
        fields = (
            "status",
            "is_paid_in_full",
            "max_meetings_override",
            "sponsorship_level_name",
            "sponsorship_level",
        )


class TrackSerializer(serializers.ModelSerializer):
    resolved_display_name = serializers.CharField(read_only=True)

    class Meta:
        model = Track
        fields = ("id", "name", "display_name", "resolved_display_name", "order")


class DelegateSerializer(serializers.ModelSerializer):
    company = CompanySerializer(read_only=True)

    class Meta:
        model = Delegate
        fields = (
            "id",
            "first_name",
            "last_name",
            "email",
            "title",
            "phone",
            "headshot_url",
            "company",
            "is_active",
        )


class ConferenceDelegateSerializer(serializers.ModelSerializer):
    delegate = DelegateSerializer(read_only=True)
    track = TrackSerializer(read_only=True)

    class Meta:
        model = ConferenceDelegate
        fields = (
            "id",
            "status",
            "max_meetings_override",
            "track",
            "delegate",
        )


class ConferenceListSerializer(serializers.ModelSerializer):
    class Meta:
        model = Conference
        fields = (
            "id",
            "name",
            "code",
            "start_date",
            "end_date",
            "status",
            "timezone",
            "event_type",
        )


class EventDelegateSerializer(serializers.ModelSerializer):
    id = serializers.UUIDField(source="delegate.id", read_only=True)
    first_name = serializers.CharField(source="delegate.first_name", read_only=True)
    last_name = serializers.CharField(source="delegate.last_name", read_only=True)
    email = serializers.EmailField(source="delegate.email", read_only=True)
    title = serializers.CharField(source="delegate.title", read_only=True)
    phone = serializers.CharField(source="delegate.phone", read_only=True)
    headshot_url = serializers.URLField(source="delegate.headshot_url", read_only=True)
    is_active = serializers.BooleanField(source="delegate.is_active", read_only=True)
    company = CompanySerializer(source="delegate.company", read_only=True)
    conference_delegate_id = serializers.UUIDField(source="id", read_only=True)
    conference_status = serializers.CharField(source="status", read_only=True)
    track = TrackSerializer(read_only=True)
    max_meetings_override = serializers.IntegerField(read_only=True)
    naw_information = serializers.SerializerMethodField()

    class Meta:
        model = ConferenceDelegate
        fields = (
            "id",
            "first_name",
            "last_name",
            "email",
            "title",
            "phone",
            "headshot_url",
            "is_active",
            "company",
            "conference_delegate_id",
            "conference_status",
            "max_meetings_override",
            "track",
            "naw_information",
        )

    def get_naw_information(self, obj):
        # Return event-specific NAW rows; include conference-agnostic rows as fallback.
        prefetched = getattr(obj.delegate, "prefetched_naw_information", None)
        if prefetched is None:
            queryset = obj.delegate.naw_information.filter(
                conference_id__in=[obj.conference_id, None]
            )
            return NAWInformationSerializer(queryset, many=True).data

        filtered = [
            item
            for item in prefetched
            if item.conference_id in {obj.conference_id, None}
        ]
        return NAWInformationSerializer(filtered, many=True).data


class ConferenceDetailSerializer(serializers.ModelSerializer):
    sponsors = ConferenceSponsorshipSerializer(
        source="sponsorships", many=True, read_only=True
    )
    delegates = EventDelegateSerializer(
        source="conference_delegates", many=True, read_only=True
    )
    tracks = TrackSerializer(many=True, read_only=True)
    priority_question_map = serializers.JSONField(read_only=True)

    class Meta:
        model = Conference
        fields = (
            "id",
            "name",
            "code",
            "start_date",
            "end_date",
            "status",
            "timezone",
            "location",
            "event_type",
            "sponsors",
            "delegates",
            "tracks",
            "priority_question_map",
        )


class NAWInformationSerializer(serializers.ModelSerializer):
    class Meta:
        model = NAWInformation
        fields = ("id", "conference", "source", "payload")


class RankingItemInputSerializer(serializers.Serializer):
    delegate_id = serializers.UUIDField()
    rank = serializers.IntegerField(min_value=1)


class RankingSubmissionUpsertSerializer(serializers.Serializer):
    status = serializers.ChoiceField(choices=RankingSubmission.STATUS_CHOICES)
    items = RankingItemInputSerializer(many=True)

    def validate(self, attrs):
        items = attrs.get("items", [])
        delegate_ids = [item["delegate_id"] for item in items]
        ranks = [item["rank"] for item in items]
        if len(delegate_ids) != len(set(delegate_ids)):
            raise serializers.ValidationError("Duplicate delegate in ranking items.")
        if len(ranks) != len(set(ranks)):
            raise serializers.ValidationError("Duplicate rank in ranking items.")
        return attrs


class RandomRankingGenerationSerializer(serializers.Serializer):
    seed = serializers.IntegerField(required=False, allow_null=True)
    status = serializers.ChoiceField(
        choices=RankingSubmission.STATUS_CHOICES,
        required=False,
        default=RankingSubmission.STATUS_SUBMITTED,
    )
    max_rank = serializers.IntegerField(required=False, allow_null=True, min_value=1)
    no_replace = serializers.BooleanField(required=False, default=False)


class RankingItemSerializer(serializers.ModelSerializer):
    class Meta:
        model = RankingItem
        fields = ("id", "delegate", "rank")


class RankingSubmissionSerializer(serializers.ModelSerializer):
    items = RankingItemSerializer(many=True, read_only=True)

    class Meta:
        model = RankingSubmission
        fields = ("id", "status", "submitted_at", "submitted_by", "items")


class ConferenceSchedulingSettingsSerializer(serializers.ModelSerializer):
    class Meta:
        model = ConferenceSchedulingSettings
        fields = (
            "id",
            "conference",
            "meeting_day_start",
            "meeting_day_end",
            "meeting_length_minutes",
            "timezone",
            "two_day_time_option",
            "default_max_meetings_per_sponsor",
            "default_max_meetings_per_delegate",
            "ranking_deadline_at",
        )
        read_only_fields = ("id", "conference")

    def validate(self, attrs):
        start = attrs.get(
            "meeting_day_start",
            getattr(self.instance, "meeting_day_start", None),
        )
        end = attrs.get(
            "meeting_day_end",
            getattr(self.instance, "meeting_day_end", None),
        )
        if start and end and end <= start:
            raise serializers.ValidationError(
                "meeting_day_end must be later than meeting_day_start."
            )
        return attrs
