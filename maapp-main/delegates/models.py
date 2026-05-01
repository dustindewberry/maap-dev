from django.db import models
from core.models import TimeStampedUUIDModel


class Delegate(TimeStampedUUIDModel):
    """
    A person who attends conferences/dinners and can be booked for meetings.
    Imported from Salesforce and/or BigQuery.

    Delegates belong to a Company (their employer).
    """

    # External IDs (nullable because the record may come from SF or BQ or both)
    salesforce_id = models.CharField(max_length=64, null=True, blank=True, unique=True)
    bigquery_id = models.CharField(max_length=128, null=True, blank=True, unique=True)

    company = models.ForeignKey(
        "companies.Company",
        on_delete=models.PROTECT,
        related_name="delegates",
    )

    first_name = models.CharField(max_length=150)
    last_name = models.CharField(max_length=150)

    # Email may be absent in some datasets; unique=True is safe because NULLs can repeat in Postgres.
    email = models.EmailField(null=True, blank=True, unique=True)

    title = models.CharField(max_length=255, blank=True)
    phone = models.CharField(max_length=50, blank=True)
    headshot_url = models.URLField(blank=True, max_length=1024)

    SOURCE_SF = "salesforce"
    SOURCE_BQ = "bigquery"
    SOURCE_BOTH = "both"
    SOURCE_MANUAL = "manual"
    SOURCE_CHOICES = [
        (SOURCE_SF, "Salesforce"),
        (SOURCE_BQ, "BigQuery"),
        (SOURCE_BOTH, "Both"),
        (SOURCE_MANUAL, "Manual"),
    ]
    source = models.CharField(max_length=20, choices=SOURCE_CHOICES, default=SOURCE_SF)

    is_active = models.BooleanField(default=True)

    class Meta:
        indexes = [
            models.Index(fields=["company"]),
            models.Index(fields=["last_name", "first_name"]),
            models.Index(fields=["salesforce_id"]),
            models.Index(fields=["bigquery_id"]),
        ]

    def save(self, *args, **kwargs):
        # Normalize email (avoid duplicates with different casing/spaces)
        if self.email:
            self.email = self.email.strip().lower()
        if self.headshot_url:
            self.headshot_url = self.headshot_url.strip()
        super().save(*args, **kwargs)

    @property
    def full_name(self) -> str:
        return f"{self.first_name} {self.last_name}".strip()

    def __str__(self) -> str:
        return self.full_name


class DelegateProfile(TimeStampedUUIDModel):
    """
    1:1 extended profile fields (if needed later).
    Keep minimal for now.
    """

    delegate = models.OneToOneField(
        Delegate,
        on_delete=models.CASCADE,
        related_name="profile",
    )

    bio = models.TextField(blank=True)
    linkedin_url = models.URLField(blank=True, max_length=1024)

    def __str__(self) -> str:
        return f"Profile({self.delegate.full_name})"


class NAWInformation(TimeStampedUUIDModel):
    """
    Flexible NAW/extra info that might come from SF/BQ.
    Often varies per conference/year, so conference is optional.
    """

    delegate = models.ForeignKey(
        Delegate,
        on_delete=models.CASCADE,
        related_name="naw_information",
    )
    conference = models.ForeignKey(
        "conferences.Conference",
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="naw_information",
    )

    source = models.CharField(max_length=50, blank=True)
    payload = models.JSONField(default=dict, blank=True)

    class Meta:
        constraints = [
            # If you want "at most one NAW record per delegate per conference", keep this:
            models.UniqueConstraint(
                fields=["delegate", "conference"],
                name="uniq_naw_per_delegate_per_conference",
            )
        ]

    def __str__(self) -> str:
        return f"NAW({self.delegate.full_name})"


class ConferenceDelegate(TimeStampedUUIDModel):
    """
    Join table: which delegates are attending which conferences.
    Powers "Attendees tab".
    """

    conference = models.ForeignKey(
        "conferences.Conference",
        on_delete=models.CASCADE,
        related_name="conference_delegates",
    )
    delegate = models.ForeignKey(
        Delegate,
        on_delete=models.CASCADE,
        related_name="conference_delegates",
    )

    max_meetings_override = models.PositiveSmallIntegerField(null=True, blank=True)

    # Optional: track assignment for filtering
    track = models.ForeignKey(
        "conferences.Track",
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="conference_delegates",
    )

    STATUS_INVITED = "invited"
    STATUS_CONFIRMED = "confirmed"
    STATUS_ATTENDED = "attended"
    STATUS_CANCELLED = "cancelled"
    STATUS_CHOICES = [
        (STATUS_INVITED, "Invited"),
        (STATUS_CONFIRMED, "Confirmed"),
        (STATUS_ATTENDED, "Attended"),
        (STATUS_CANCELLED, "Cancelled"),
    ]
    status = models.CharField(
        max_length=20, choices=STATUS_CHOICES, default=STATUS_CONFIRMED
    )

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["conference", "delegate"],
                name="uniq_delegate_per_conference",
            )
        ]
        indexes = [
            models.Index(fields=["conference", "status"]),
            models.Index(fields=["delegate"]),
        ]

    def __str__(self) -> str:
        return f"{self.conference} ↔ {self.delegate.full_name}"


class DelegatePreviousMeeting(TimeStampedUUIDModel):
    """
    Historical meetings (imported), useful for ranking/scheduling signals later.
    """

    delegate = models.ForeignKey(
        Delegate,
        on_delete=models.CASCADE,
        related_name="previous_meetings",
    )
    sponsor_company = models.ForeignKey(
        "companies.SponsorCompany",
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="delegate_previous_meetings",
    )

    occurred_on = models.DateField(null=True, blank=True)
    notes = models.TextField(blank=True)
    rating = models.PositiveSmallIntegerField(null=True, blank=True)

    def __str__(self) -> str:
        return f"PrevMeeting({self.delegate.full_name})"
