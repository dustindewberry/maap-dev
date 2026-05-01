from django.db import models
from core.models import TimeStampedUUIDModel

class Company(TimeStampedUUIDModel):
    salesforce_id = models.CharField(max_length=64, unique=True)

    TYPE_ASSEMBLY = "assembly"
    TYPE_SPONSOR = "sponsor"
    TYPE_BOTH = "both"
    TYPE_CHOICES = [
        (TYPE_ASSEMBLY, "Assembly"),
        (TYPE_SPONSOR, "Sponsor"),
        (TYPE_BOTH, "Both"),
    ]

    name = models.CharField(max_length=255)
    company_type = models.CharField(max_length=20, choices=TYPE_CHOICES, default=TYPE_ASSEMBLY)

    class Meta:
        indexes = [
            models.Index(fields=["salesforce_id"]),
            models.Index(fields=["name"]),
        ]
    

    def __str__(self) -> str:
        return self.name


class SponsorCompany(TimeStampedUUIDModel):
    company = models.OneToOneField(Company, on_delete=models.CASCADE, related_name="sponsor_company")
    host_emails = models.TextField(blank=True, default="")

    # Add sponsor-specific fields later (billing contact, notes, etc.)

    def __str__(self) -> str:
        return f"SponsorCompany({self.company.name})"
