from django.db import models
from core.models import TimeStampedUUIDModel
from datetime import time


class Conference(TimeStampedUUIDModel):
    # Imported from Salesforce (use dummy unique values for manual dev data)
    salesforce_id = models.CharField(max_length=64, unique=True)

    name = models.CharField(max_length=255)

    # Optional short code like "CISO1" (nice for UI/filtering)
    code = models.CharField(max_length=50, blank=True)

    start_date = models.DateField()
    end_date = models.DateField()

    timezone = models.CharField(max_length=64, default="UTC")
    location = models.CharField(max_length=255, blank=True)

    priority_question_map = models.JSONField(default=dict, blank=True)
    priority_question_raw = models.JSONField(default=list, blank=True)

    STATUS_DRAFT = "draft"
    STATUS_ACTIVE = "active"
    STATUS_ARCHIVED = "archived"
    STATUS_CHOICES = [
        (STATUS_DRAFT, "Draft"),
        (STATUS_ACTIVE, "Active"),
        (STATUS_ARCHIVED, "Archived"),
    ]
    status = models.CharField(
        max_length=20, choices=STATUS_CHOICES, default=STATUS_DRAFT
    )

    EVENT_TYPE_ASSEMBLY = "assembly"
    EVENT_TYPE_DINNER = "dinner"
    EVENT_TYPE_CHOICES = [
        (EVENT_TYPE_ASSEMBLY, "Assembly"),
        (EVENT_TYPE_DINNER, "Dinner"),
    ]

    SF_SOURCE_TRACK_CONTAINER = "track_container"
    SF_SOURCE_EVENT = "event"
    SF_SOURCE_CHOICES = [
        (SF_SOURCE_TRACK_CONTAINER, "Track Container"),
        (SF_SOURCE_EVENT, "Event"),
    ]

    event_type = models.CharField(
        max_length=20,
        choices=EVENT_TYPE_CHOICES,
        default=EVENT_TYPE_ASSEMBLY,
    )

    salesforce_source_type = models.CharField(
        max_length=30,
        choices=SF_SOURCE_CHOICES,
        default=SF_SOURCE_TRACK_CONTAINER,
    )

    class Meta:
        indexes = [
            models.Index(fields=["salesforce_id"]),
            models.Index(fields=["start_date"]),
            models.Index(fields=["status"]),
        ]

    def __str__(self) -> str:
        return self.code or self.name


class Track(TimeStampedUUIDModel):
    salesforce_id = models.CharField(max_length=64, unique=True, null=True, blank=True)

    conference = models.ForeignKey(
        Conference,
        on_delete=models.CASCADE,
        related_name="tracks",
    )
    name = models.CharField(max_length=255)
    display_name = models.CharField(max_length=255, blank=True, default="")
    order = models.PositiveIntegerField(default=0)

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["conference", "name"], name="uniq_track_name_per_conference"
            )
        ]
        indexes = [
            models.Index(fields=["conference", "order"]),
        ]

    def __str__(self) -> str:
        return f"{self.conference}: {self.name}"

    @property
    def resolved_display_name(self) -> str:
        return self.display_name or self.name


class SponsorshipLevel(TimeStampedUUIDModel):
    code = models.CharField(max_length=20, unique=True)  # gold/silver/bronze
    name = models.CharField(max_length=50)
    priority = models.PositiveSmallIntegerField()  # higher = better

    class Meta:
        indexes = [models.Index(fields=["priority"])]

    def __str__(self) -> str:
        return f"{self.name} (priority {self.priority})"


class ConferenceFAQ(TimeStampedUUIDModel):
    conference = models.ForeignKey(
        Conference,
        on_delete=models.CASCADE,
        related_name="faqs",
    )
    question = models.CharField(max_length=500)
    answer = models.TextField(blank=True)
    order = models.PositiveIntegerField(default=0)

    class Meta:
        indexes = [
            models.Index(fields=["conference", "order"]),
        ]

    def __str__(self) -> str:
        return f"{self.conference}: {self.question[:60]}"


class MarketingMaterial(TimeStampedUUIDModel):
    conference = models.ForeignKey(
        Conference,
        on_delete=models.CASCADE,
        related_name="marketing_materials",
    )
    title = models.CharField(max_length=255)

    TYPE_LINK = "link"
    TYPE_PDF = "pdf"
    TYPE_OTHER = "other"
    TYPE_CHOICES = [
        (TYPE_LINK, "Link"),
        (TYPE_PDF, "PDF"),
        (TYPE_OTHER, "Other"),
    ]
    material_type = models.CharField(
        max_length=20, choices=TYPE_CHOICES, default=TYPE_LINK
    )

    url = models.URLField(blank=True)  # you can swap to a FileField later (S3, etc.)
    order = models.PositiveIntegerField(default=0)

    class Meta:
        indexes = [
            models.Index(fields=["conference", "order"]),
        ]

    def __str__(self) -> str:
        return f"{self.conference}: {self.title}"


class ConferenceSponsorship(TimeStampedUUIDModel):
    """
    Controls sponsor access to a conference.
    If a sponsor company is linked here, sponsor users of that company can view the conference.
    """

    # Imported from Salesforce (optional to keep required; use dummy unique values for manual testing)
    salesforce_id = models.CharField(max_length=64, unique=True)

    max_meetings_override = models.PositiveSmallIntegerField(null=True, blank=True)
    is_paid_in_full = models.BooleanField(default=False)

    conference = models.ForeignKey(
        Conference,
        on_delete=models.CASCADE,
        related_name="sponsorships",
    )
    sponsor_company = models.ForeignKey(
        "companies.SponsorCompany",
        on_delete=models.CASCADE,
        related_name="conference_sponsorships",
    )

    # Placeholder until we build Sponsors app properly
    sponsorship_level_name = models.CharField(max_length=100, blank=True)

    sponsorship_level = models.ForeignKey(
        SponsorshipLevel,
        null=True,
        blank=True,
        on_delete=models.PROTECT,
        related_name="conference_sponsorships",
    )

    STATUS_ACTIVE = "active"
    STATUS_CANCELLED = "cancelled"
    STATUS_CHOICES = [
        (STATUS_ACTIVE, "Active"),
        (STATUS_CANCELLED, "Cancelled"),
    ]
    status = models.CharField(
        max_length=20, choices=STATUS_CHOICES, default=STATUS_ACTIVE
    )

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["conference", "sponsor_company"],
                name="uniq_conference_sponsor_company",
            )
        ]
        indexes = [
            models.Index(fields=["sponsor_company", "conference"]),
            models.Index(fields=["conference", "status"]),
        ]

    def __str__(self) -> str:
        return f"{self.conference} sponsorship by {self.sponsor_company.company.name}"


# conferences/models.py
class ConferenceSponsorshipTrack(TimeStampedUUIDModel):
    salesforce_id = models.CharField(max_length=64, unique=True)
    conference_sponsorship = models.ForeignKey(
        ConferenceSponsorship, on_delete=models.CASCADE, related_name="track_links"
    )
    track = models.ForeignKey(
        "conferences.Track", on_delete=models.PROTECT, related_name="sponsor_links"
    )
    sponsorship_level_name = models.CharField(max_length=200, blank=True)
    status = models.CharField(max_length=20, default="active")


class ConferenceSchedulingSettings(TimeStampedUUIDModel):
    conference = models.OneToOneField(
        "conferences.Conference",
        on_delete=models.CASCADE,
        related_name="scheduling_settings",
    )

    meeting_day_start = models.TimeField(default=time(11, 0))
    meeting_day_end = models.TimeField(default=time(16, 0))
    meeting_length_minutes = models.PositiveSmallIntegerField(default=30)
    timezone = models.CharField(
        max_length=64,
        blank=True,
        default="",
        help_text="Optional override timezone for meeting slot generation.",
    )
    TWO_DAY_OPTION_DEFAULT = "default"
    TWO_DAY_OPTION_1 = "option_1"
    TWO_DAY_OPTION_2 = "option_2"
    TWO_DAY_OPTION_3 = "option_3"
    TWO_DAY_OPTION_4 = "option_4"
    TWO_DAY_OPTION_5 = "option_5"
    TWO_DAY_TIME_OPTION_CHOICES = [
        (TWO_DAY_OPTION_DEFAULT, "Default (same hours both days)"),
        (TWO_DAY_OPTION_1, "Option 1"),
        (TWO_DAY_OPTION_2, "Option 2"),
        (TWO_DAY_OPTION_3, "Option 3"),
        (TWO_DAY_OPTION_4, "Option 4"),
        (TWO_DAY_OPTION_5, "Option 5"),
    ]
    two_day_time_option = models.CharField(
        max_length=20,
        choices=TWO_DAY_TIME_OPTION_CHOICES,
        default=TWO_DAY_OPTION_DEFAULT,
    )

    default_max_meetings_per_sponsor = models.PositiveSmallIntegerField(default=14)
    default_max_meetings_per_delegate = models.PositiveSmallIntegerField(default=10)

    ranking_deadline_at = models.DateTimeField(null=True, blank=True)

    def __str__(self) -> str:
        return f"SchedulingSettings({self.conference})"
