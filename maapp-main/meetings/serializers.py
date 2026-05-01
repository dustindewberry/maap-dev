from rest_framework import serializers

from datetime import UTC

from conferences.models import ConferenceSponsorship
from delegates.models import ConferenceDelegate, Delegate
from meetings.models import (
    DelegateSlotBlock,
    Meeting,
    MeetingSlot,
    ScheduleRun,
    SponsorSlotBlock,
)


class MeetingSlotSerializer(serializers.ModelSerializer):
    date = serializers.SerializerMethodField()
    start_time = serializers.SerializerMethodField()
    end_time = serializers.SerializerMethodField()
    display_timezone = serializers.SerializerMethodField()

    class Meta:
        model = MeetingSlot
        fields = (
            "id",
            "slot_index",
            "starts_at",
            "ends_at",
            "date",
            "start_time",
            "end_time",
            "display_timezone",
            "is_active",
        )

    def get_date(self, obj):
        return obj.starts_at.astimezone(UTC).date().isoformat()

    def get_start_time(self, obj):
        return obj.starts_at.astimezone(UTC).strftime("%H:%M")

    def get_end_time(self, obj):
        return obj.ends_at.astimezone(UTC).strftime("%H:%M")

    def get_display_timezone(self, obj):
        settings = getattr(obj.conference, "scheduling_settings", None)
        return (getattr(settings, "timezone", "") or obj.conference.timezone or "UTC").strip()


class ScheduleRunSerializer(serializers.ModelSerializer):
    class Meta:
        model = ScheduleRun
        fields = ("id", "status", "generated_at", "generated_by", "parameters")


class MeetingSerializer(serializers.ModelSerializer):
    slot = MeetingSlotSerializer(read_only=True)
    delegate_name = serializers.CharField(source="delegate.full_name", read_only=True)
    sponsor_company_name = serializers.CharField(
        source="conference_sponsorship.sponsor_company.company.name", read_only=True
    )

    class Meta:
        model = Meeting
        fields = (
            "id",
            "schedule_run",
            "slot",
            "delegate",
            "delegate_name",
            "conference_sponsorship",
            "sponsor_company_name",
            "source",
            "status",
            "rank_used",
            "sponsor_level_priority_used",
            "created_by",
            "created_at",
            "updated_at",
        )
        read_only_fields = (
            "id",
            "source",
            "rank_used",
            "sponsor_level_priority_used",
            "created_by",
            "created_at",
            "updated_at",
        )


class MeetingWriteSerializer(serializers.ModelSerializer):
    class Meta:
        model = Meeting
        fields = (
            "id",
            "schedule_run",
            "slot",
            "delegate",
            "conference_sponsorship",
            "status",
        )
        read_only_fields = ("id",)

    def _conference_id(self):
        return self.context.get("conference_id")

    def validate(self, attrs):
        conference_id = self._conference_id()
        if not conference_id:
            raise serializers.ValidationError("conference_id is required in serializer context.")

        slot = attrs.get("slot") or getattr(self.instance, "slot", None)
        delegate = attrs.get("delegate") or getattr(self.instance, "delegate", None)
        sponsorship = attrs.get("conference_sponsorship") or getattr(
            self.instance, "conference_sponsorship", None
        )
        status_value = attrs.get("status", getattr(self.instance, "status", None))

        if slot is None or delegate is None or sponsorship is None:
            raise serializers.ValidationError("slot, delegate and conference_sponsorship are required.")

        if str(slot.conference_id) != str(conference_id):
            raise serializers.ValidationError("Meeting slot must belong to the requested event.")
        if str(sponsorship.conference_id) != str(conference_id):
            raise serializers.ValidationError("Sponsor must belong to the requested event.")
        if not ConferenceDelegate.objects.filter(
            conference_id=conference_id, delegate=delegate
        ).exclude(status=ConferenceDelegate.STATUS_CANCELLED).exists():
            raise serializers.ValidationError("Delegate must be active in the requested event.")

        if SponsorSlotBlock.objects.filter(
            conference_sponsorship=sponsorship, slot=slot
        ).exists():
            raise serializers.ValidationError("Selected slot is blocked for this sponsor.")
        if DelegateSlotBlock.objects.filter(
            conference_delegate__conference_id=conference_id,
            conference_delegate__delegate=delegate,
            slot=slot,
        ).exists():
            raise serializers.ValidationError("Selected slot is blocked for this delegate.")

        if status_value != Meeting.STATUS_CANCELLED:
            self._validate_slot_conflicts(
                slot=slot,
                delegate=delegate,
                sponsorship=sponsorship,
                instance=self.instance,
            )
            self._validate_caps(
                conference_id=conference_id,
                delegate=delegate,
                sponsorship=sponsorship,
                instance=self.instance,
            )

        return attrs

    def _validate_caps(self, conference_id, delegate: Delegate, sponsorship: ConferenceSponsorship, instance):
        conference = sponsorship.conference
        settings = getattr(conference, "scheduling_settings", None)
        if not settings:
            raise serializers.ValidationError("Conference scheduling settings are missing.")

        conference_delegate = ConferenceDelegate.objects.filter(
            conference_id=conference_id, delegate=delegate
        ).exclude(status=ConferenceDelegate.STATUS_CANCELLED).first()
        if not conference_delegate:
            raise serializers.ValidationError("Delegate must be active in the requested event.")

        sponsor_cap = (
            sponsorship.max_meetings_override
            or settings.default_max_meetings_per_sponsor
        )
        delegate_cap = (
            conference_delegate.max_meetings_override
            or settings.default_max_meetings_per_delegate
        )

        sponsor_count_qs = Meeting.objects.filter(
            conference_sponsorship=sponsorship
        ).exclude(status=Meeting.STATUS_CANCELLED)
        delegate_count_qs = Meeting.objects.filter(delegate=delegate, slot__conference=conference).exclude(
            status=Meeting.STATUS_CANCELLED
        )

        if instance:
            sponsor_count_qs = sponsor_count_qs.exclude(pk=instance.pk)
            delegate_count_qs = delegate_count_qs.exclude(pk=instance.pk)

        if sponsor_count_qs.count() >= sponsor_cap:
            raise serializers.ValidationError("Sponsor has reached max allowed meetings.")
        if delegate_count_qs.count() >= delegate_cap:
            raise serializers.ValidationError("Delegate has reached max allowed meetings.")

    def _validate_slot_conflicts(self, slot, delegate, sponsorship, instance):
        base_qs = Meeting.objects.exclude(status=Meeting.STATUS_CANCELLED)
        if instance:
            base_qs = base_qs.exclude(pk=instance.pk)

        if base_qs.filter(delegate=delegate, slot=slot).exists():
            raise serializers.ValidationError("Delegate already has a meeting in this slot.")
        if base_qs.filter(conference_sponsorship=sponsorship, slot=slot).exists():
            raise serializers.ValidationError("Sponsor already has a meeting in this slot.")
        if base_qs.filter(
            conference_sponsorship=sponsorship,
            delegate=delegate,
        ).exists():
            raise serializers.ValidationError("Meeting between sponsor and delegate already exists.")

    def create(self, validated_data):
        validated_data["source"] = Meeting.SOURCE_MANUAL
        validated_data["created_by"] = self.context["request"].user
        return super().create(validated_data)


class EventScheduleSerializer(serializers.Serializer):
    schedule_run = ScheduleRunSerializer(allow_null=True)
    meetings = MeetingSerializer(many=True)


class SponsorSlotBlockSerializer(serializers.ModelSerializer):
    slot = MeetingSlotSerializer(read_only=True)
    sponsor_company_name = serializers.CharField(
        source="conference_sponsorship.sponsor_company.company.name", read_only=True
    )

    class Meta:
        model = SponsorSlotBlock
        fields = (
            "id",
            "conference_sponsorship",
            "sponsor_company_name",
            "slot",
            "reason",
            "created_at",
            "updated_at",
        )
        read_only_fields = ("id", "created_at", "updated_at")


class SponsorSlotBlockWriteSerializer(serializers.ModelSerializer):
    class Meta:
        model = SponsorSlotBlock
        fields = ("id", "conference_sponsorship", "slot", "reason")
        read_only_fields = ("id",)

    def validate(self, attrs):
        conference_id = self.context.get("conference_id")
        if not conference_id:
            raise serializers.ValidationError("conference_id query param is required.")
        sponsorship = attrs.get("conference_sponsorship") or getattr(
            self.instance, "conference_sponsorship", None
        )
        slot = attrs.get("slot") or getattr(self.instance, "slot", None)

        if not sponsorship or not slot:
            raise serializers.ValidationError("conference_sponsorship and slot are required.")
        if str(sponsorship.conference_id) != str(conference_id):
            raise serializers.ValidationError("Sponsor must belong to this event.")
        if str(slot.conference_id) != str(conference_id):
            raise serializers.ValidationError("Slot must belong to this event.")
        return attrs


class DelegateSlotBlockSerializer(serializers.ModelSerializer):
    slot = MeetingSlotSerializer(read_only=True)
    delegate_name = serializers.CharField(
        source="conference_delegate.delegate.full_name", read_only=True
    )

    class Meta:
        model = DelegateSlotBlock
        fields = (
            "id",
            "conference_delegate",
            "delegate_name",
            "slot",
            "reason",
            "created_at",
            "updated_at",
        )
        read_only_fields = ("id", "created_at", "updated_at")


class DelegateSlotBlockWriteSerializer(serializers.ModelSerializer):
    class Meta:
        model = DelegateSlotBlock
        fields = ("id", "conference_delegate", "slot", "reason")
        read_only_fields = ("id",)

    def validate(self, attrs):
        conference_id = self.context.get("conference_id")
        if not conference_id:
            raise serializers.ValidationError("conference_id query param is required.")
        conference_delegate = attrs.get("conference_delegate") or getattr(
            self.instance, "conference_delegate", None
        )
        slot = attrs.get("slot") or getattr(self.instance, "slot", None)

        if not conference_delegate or not slot:
            raise serializers.ValidationError("conference_delegate and slot are required.")
        if str(conference_delegate.conference_id) != str(conference_id):
            raise serializers.ValidationError("Conference delegate must belong to this event.")
        if str(slot.conference_id) != str(conference_id):
            raise serializers.ValidationError("Slot must belong to this event.")
        return attrs
