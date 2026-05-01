from __future__ import annotations

from typing import Optional

from django.utils import timezone

from accounts.models import SponsorCompanyUser, User
from conferences.models import Conference, ConferenceSponsorship


def get_accessible_conference_sponsorships_queryset(user: User):
    """
    Return ConferenceSponsorship records visible to this sponsor user.
    This is the best base queryset for sponsor event list pages.
    """
    sponsor_company = get_sponsor_company(user)
    if not sponsor_company:
        return ConferenceSponsorship.objects.none()

    return (
        ConferenceSponsorship.objects.select_related(
            "conference",
            "sponsor_company",
            "sponsor_company__company",
            "sponsorship_level",
        )
        .prefetch_related(
            "track_links",
            "track_links__track",
        )
        .filter(sponsor_company=sponsor_company)
        .order_by("-conference__start_date", "-conference__created_at")
    )


def get_sponsor_user(user: User) -> Optional[SponsorCompanyUser]:
    """
    Return SponsorCompanyUser if the user is an active sponsor user.
    """
    if not user or not user.is_authenticated:
        return None

    sponsor_user = getattr(user, "sponsor_user", None)
    if not sponsor_user:
        return None

    if not user.is_active:
        return None

    if not sponsor_user.is_active:
        return None

    return sponsor_user


def get_sponsor_company(user: User):
    """
    Return the SponsorCompany for this user.
    """
    sponsor_user = get_sponsor_user(user)
    if not sponsor_user:
        return None
    return sponsor_user.sponsor_company


def get_conference_sponsorship_for_user(
    user: User,
    conference: Conference,
) -> Optional[ConferenceSponsorship]:
    sponsor_company = get_sponsor_company(user)
    if not sponsor_company:
        return None

    return (
        ConferenceSponsorship.objects.select_related(
            "conference",
            "sponsor_company",
            "sponsor_company__company",
            "sponsorship_level",
            "ranking_submission",
        )
        .prefetch_related(
            "track_links",
            "track_links__track",
        )
        .filter(
            conference=conference,
            sponsor_company=sponsor_company,
        )
        .first()
    )


def sponsor_user_can_access_conference(user: User, conference: Conference) -> bool:
    """
    Sponsor user can open conference only if sponsorship is active and paid in full.
    """
    sponsorship = get_conference_sponsorship_for_user(user, conference)
    return sponsorship_allows_portal_access(sponsorship)


def sponsorship_allows_portal_access(
    sponsorship: Optional[ConferenceSponsorship],
) -> bool:
    if not sponsorship:
        return False
    if sponsorship.status != ConferenceSponsorship.STATUS_ACTIVE:
        return False
    if not sponsorship.is_paid_in_full:
        return False
    return True


def sponsor_user_can_submit_ranking(user: User, conference: Conference) -> bool:
    """
    Check if sponsor user can submit ranking.
    """
    sponsorship = get_conference_sponsorship_for_user(user, conference)
    if not sponsorship_allows_portal_access(sponsorship):
        return False

    scheduling_settings = getattr(conference, "scheduling_settings", None)
    if not scheduling_settings:
        return True

    if scheduling_settings.ranking_deadline_at is None:
        return True

    return timezone.now() <= scheduling_settings.ranking_deadline_at


def get_sponsor_track_ids_for_conference(user: User, conference: Conference) -> set:
    sponsorship = get_conference_sponsorship_for_user(user, conference)
    if not sponsorship_allows_portal_access(sponsorship):
        return set()

    return set(sponsorship.track_links.values_list("track_id", flat=True))
