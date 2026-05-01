from django.contrib.auth import get_user_model
from django.urls import reverse
from rest_framework import status
from rest_framework.test import APITestCase

from accounts.models import AdminUser
from companies.models import Company, SponsorCompany
from conferences.models import (
    Conference,
    ConferenceSponsorship,
    ConferenceSponsorshipTrack,
    Track,
)


class ConferenceAdminDetailTests(APITestCase):
    def setUp(self):
        user_model = get_user_model()
        self.user = user_model.objects.create_user(
            username="admin@example.com",
            email="admin@example.com",
            password="testpass123",
        )
        AdminUser.objects.create(user=self.user)
        self.client.force_authenticate(user=self.user)

    def test_admin_event_detail_includes_sponsor_track_names(self):
        conference = Conference.objects.create(
            salesforce_id="conference-sf-1",
            name="Spring Assembly",
            code="SPRING1",
            start_date="2026-05-01",
            end_date="2026-05-02",
            status=Conference.STATUS_ACTIVE,
            timezone="UTC",
        )
        track = Track.objects.create(
            conference=conference,
            salesforce_id="track-sf-1",
            name="Infrastructure",
            display_name="Infrastructure Leaders",
            order=1,
        )
        company = Company.objects.create(
            salesforce_id="company-sf-1",
            name="Acme Sponsor",
            company_type=Company.TYPE_SPONSOR,
        )
        sponsor_company = SponsorCompany.objects.create(company=company)
        sponsorship = ConferenceSponsorship.objects.create(
            salesforce_id="sponsorship-sf-1",
            conference=conference,
            sponsor_company=sponsor_company,
            sponsorship_level_name="Gold",
            status=ConferenceSponsorship.STATUS_ACTIVE,
            is_paid_in_full=True,
        )
        ConferenceSponsorshipTrack.objects.create(
            salesforce_id="sponsorship-track-sf-1",
            conference_sponsorship=sponsorship,
            track=track,
            sponsorship_level_name="Gold",
            status="active",
        )

        response = self.client.get(reverse("conference-detail", args=[conference.id]))

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(len(response.data["sponsors"]), 1)
        self.assertEqual(response.data["sponsors"][0]["tracks"], ["Infrastructure"])
