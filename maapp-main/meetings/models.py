from django.conf import settings
from django.core.exceptions import ValidationError
from django.db import models
from django.db.models import Q, F

from core.models import TimeStampedUUIDModel


# ------------------------
# 1) Rankings (input)
# ------------------------


class RankingSubmission(TimeStampedUUIDModel):
    """
    One ranking per sponsor per conference (via ConferenceSponsorship).
    """

    conference_sponsorship = models.OneToOneField(
        "conferences.ConferenceSponsorship",
        on_delete=models.CASCADE,
        related_name="ranking_submission",
    )

    STATUS_DRAFT = "draft"
    STATUS_SUBMITTED = "submitted"
    STATUS_CHOICES = [
        (STATUS_DRAFT, "Draft"),
        (STATUS_SUBMITTED, "Submitted"),
    ]
    status = models.CharField(
        max_length=20, choices=STATUS_CHOICES, default=STATUS_DRAFT
    )

    submitted_at = models.DateTimeField(null=True, blank=True)
    submitted_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="submitted_rankings",
    )

    def __str__(self) -> str:
        return f"Ranking({self.conference_sponsorship})"


class RankingItem(TimeStampedUUIDModel):
    submission = models.ForeignKey(
        RankingSubmission,
        on_delete=models.CASCADE,
        related_name="items",
    )
    delegate = models.ForeignKey(
        "delegates.Delegate",
        on_delete=models.CASCADE,
        related_name="ranking_items",
    )
    rank = models.PositiveSmallIntegerField()  # 1..15 etc.

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["submission", "delegate"], name="uniq_delegate_per_submission"
            ),
            models.UniqueConstraint(
                fields=["submission", "rank"], name="uniq_rank_per_submission"
            ),
            models.CheckConstraint(check=Q(rank__gte=1), name="check_rank_gte_1"),
        ]
        indexes = [
            models.Index(fields=["submission", "rank"]),
            models.Index(fields=["delegate"]),
        ]

    def clean(self):
        # Ensure delegate is attending this conference (important!)
        conf = self.submission.conference_sponsorship.conference
        if not self.delegate.conference_delegates.filter(conference=conf).exists():
            raise ValidationError("Delegate is not attending this conference.")

    def __str__(self) -> str:
        return f"{self.submission} - #{self.rank}: {self.delegate}"


# ------------------------
# 2) Schedule results (output of algorithm)
# ------------------------


class ScheduleRun(TimeStampedUUIDModel):
    conference = models.ForeignKey(
        "conferences.Conference",
        on_delete=models.CASCADE,
        related_name="schedule_runs",
    )

    STATUS_GENERATED = "generated"
    STATUS_CONFIRMED = "confirmed"
    STATUS_FAILED = "failed"
    STATUS_CHOICES = [
        (STATUS_GENERATED, "Generated"),
        (STATUS_CONFIRMED, "Confirmed"),
        (STATUS_FAILED, "Failed"),
    ]
    status = models.CharField(
        max_length=20, choices=STATUS_CHOICES, default=STATUS_GENERATED
    )

    generated_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="schedule_runs_generated",
    )
    generated_at = models.DateTimeField(auto_now_add=True)

    confirmed_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="schedule_runs_confirmed",
    )
    confirmed_at = models.DateTimeField(null=True, blank=True)

    # optional audit snapshot (store max meetings, window, etc. used by generator)
    parameters = models.JSONField(default=dict, blank=True)

    def __str__(self) -> str:
        return f"ScheduleRun({self.conference}, {self.status})"


class SponsorSlotBlock(TimeStampedUUIDModel):
    conference_sponsorship = models.ForeignKey(
        "conferences.ConferenceSponsorship",
        on_delete=models.CASCADE,
        related_name="blocked_slots",
    )
    slot = models.ForeignKey(
        "meetings.MeetingSlot",
        on_delete=models.CASCADE,
        related_name="sponsor_blocks",
    )
    reason = models.CharField(max_length=255, blank=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["conference_sponsorship", "slot"],
                name="uniq_sponsor_blocked_slot",
            )
        ]

    def clean(self):
        if self.slot.conference_id != self.conference_sponsorship.conference_id:
            raise ValidationError(
                "Blocked slot conference must match sponsorship conference."
            )


class DelegateSlotBlock(TimeStampedUUIDModel):
    conference_delegate = models.ForeignKey(
        "delegates.ConferenceDelegate",
        on_delete=models.CASCADE,
        related_name="blocked_slots",
    )
    slot = models.ForeignKey(
        "meetings.MeetingSlot",
        on_delete=models.CASCADE,
        related_name="delegate_blocks",
    )
    reason = models.CharField(max_length=255, blank=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["conference_delegate", "slot"],
                name="uniq_delegate_blocked_slot",
            )
        ]

    def clean(self):
        if self.slot.conference_id != self.conference_delegate.conference_id:
            raise ValidationError(
                "Blocked slot conference must match conference delegate conference."
            )


# ------------------------
# 3) Booking (after allocation)
# ------------------------


class MeetingSlot(TimeStampedUUIDModel):
    conference = models.ForeignKey(
        "conferences.Conference",
        on_delete=models.CASCADE,
        related_name="meeting_slots",
    )
    slot_index = models.PositiveIntegerField()  # 1..N
    starts_at = models.DateTimeField()
    ends_at = models.DateTimeField()
    is_active = models.BooleanField(default=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["conference", "slot_index"],
                name="uniq_slot_index_per_conference",
            ),
            models.CheckConstraint(
                check=Q(ends_at__gt=F("starts_at")), name="check_slot_end_after_start"
            ),
        ]
        indexes = [
            models.Index(fields=["conference", "starts_at"]),
        ]

    def __str__(self) -> str:
        return f"{self.conference} slot {self.slot_index}"


class Meeting(TimeStampedUUIDModel):
    schedule_run = models.ForeignKey(
        "meetings.ScheduleRun",
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="meetings",
    )

    slot = models.ForeignKey(
        "meetings.MeetingSlot",
        on_delete=models.CASCADE,
        related_name="meetings",
    )
    delegate = models.ForeignKey(
        "delegates.Delegate",
        on_delete=models.PROTECT,
        related_name="meetings",
    )
    conference_sponsorship = models.ForeignKey(
        "conferences.ConferenceSponsorship",
        on_delete=models.PROTECT,
        related_name="meetings",
    )

    SOURCE_GENERATED = "generated"
    SOURCE_MANUAL = "manual"
    SOURCE_CHOICES = [
        (SOURCE_GENERATED, "Generated"),
        (SOURCE_MANUAL, "Manual"),
    ]
    source = models.CharField(
        max_length=20, choices=SOURCE_CHOICES, default=SOURCE_GENERATED
    )

    STATUS_DRAFT = "draft"
    STATUS_CONFIRMED = "confirmed"
    STATUS_CANCELLED = "cancelled"
    STATUS_CHOICES = [
        (STATUS_DRAFT, "Draft"),
        (STATUS_CONFIRMED, "Confirmed"),
        (STATUS_CANCELLED, "Cancelled"),
    ]
    status = models.CharField(
        max_length=20, choices=STATUS_CHOICES, default=STATUS_DRAFT
    )

    # Optional: store “why” this meeting was assigned (audit/debug)
    rank_used = models.PositiveSmallIntegerField(null=True, blank=True)
    sponsor_level_priority_used = models.PositiveSmallIntegerField(
        null=True, blank=True
    )

    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="created_meetings",
    )

    class Meta:
        constraints = [
            # Delegate can't have two active meetings at same slot
            models.UniqueConstraint(
                fields=["delegate", "slot"],
                condition=~Q(status="cancelled"),
                name="uniq_active_meeting_delegate_slot",
            ),
            # Sponsor-company can't have two active meetings at same slot
            models.UniqueConstraint(
                fields=["conference_sponsorship", "slot"],
                condition=~Q(status="cancelled"),
                name="uniq_active_meeting_sponsor_slot",
            ),
            # Usually you want only one meeting between sponsor and delegate
            models.UniqueConstraint(
                fields=["conference_sponsorship", "delegate"],
                condition=~Q(status="cancelled"),
                name="uniq_active_meeting_sponsor_delegate",
            ),
        ]

    def clean(self):
        # slot conference must match sponsorship conference
        if self.slot.conference_id != self.conference_sponsorship.conference_id:
            raise ValidationError(
                "Meeting slot conference must match sponsorship conference."
            )

        # delegate must be attending the conference
        conf = self.slot.conference
        if not self.delegate.conference_delegates.filter(conference=conf).exists():
            raise ValidationError("Delegate is not attending this conference.")

    def __str__(self) -> str:
        return f"Meeting({self.slot.conference} | {self.delegate} | {self.conference_sponsorship})"
