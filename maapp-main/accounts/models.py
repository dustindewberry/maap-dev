import uuid
from django.contrib.auth.models import AbstractUser
from django.db import models

from django.conf import settings
from core.models import TimeStampedUUIDModel


class User(AbstractUser):
    """
    Custom user model.

    We keep Django's standard username field for simplicity (beginner-friendly),
    but we enforce unique email and recommend using email as the username value.
    """

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    email = models.EmailField(unique=True)

    def save(self, *args, **kwargs):
        if self.email:
            self.email = self.email.lower().strip()
            if not self.username:
                self.username = self.email
        super().save(*args, **kwargs)

    @property
    def is_sponsor_user(self) -> bool:
        return hasattr(self, "sponsor_user")

    @property
    def is_admin_user(self) -> bool:
        return hasattr(self, "admin_user")

    def __str__(self) -> str:
        return self.email or self.username


class AdminUser(TimeStampedUUIDModel):
    user = models.OneToOneField(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="admin_user",
    )
    is_superadmin = models.BooleanField(default=False)

    def save(self, *args, **kwargs):
        super().save(*args, **kwargs)
        if not self.user.is_staff:
            self.user.is_staff = True
            self.user.save(update_fields=["is_staff"])

    def __str__(self) -> str:
        return f"AdminUser({self.user.email})"


class SponsorCompanyUser(TimeStampedUUIDModel):

    user = models.OneToOneField(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="sponsor_user",
    )
    sponsor_company = models.ForeignKey(
        "companies.SponsorCompany",
        on_delete=models.CASCADE,
        related_name="users",
    )

    ROLE_OWNER = "owner"
    ROLE_ADMIN = "admin"
    ROLE_MEMBER = "member"
    ROLE_CHOICES = [
        (ROLE_OWNER, "Owner"),
        (ROLE_ADMIN, "Admin"),
        (ROLE_MEMBER, "Member"),
    ]
    role = models.CharField(max_length=20, choices=ROLE_CHOICES, default=ROLE_MEMBER)
    is_active = models.BooleanField(default=True)

    class Meta:
        indexes = [
            models.Index(fields=["sponsor_company", "role"]),
        ]

    @property
    def is_owner(self) -> bool:
        return self.role == self.ROLE_OWNER

    @property
    def is_admin(self) -> bool:
        return self.role in {self.ROLE_OWNER, self.ROLE_ADMIN}

    @property
    def can_manage_users(self) -> bool:
        return self.role in {self.ROLE_OWNER, self.ROLE_ADMIN}

    @property
    def is_enabled(self) -> bool:
        return self.is_active and self.user.is_active

    def __str__(self) -> str:
        return f"SponsorUser({self.user.email} @ {self.sponsor_company.company.name})"
