from django.test import TestCase

from accounts.models import SponsorCompanyUser, User
from accounts.sponsor_access import sponsor_user_can_access_conference
from companies.models import Company, SponsorCompany
from conferences.models import Conference, ConferenceSponsorship


class SponsorAccessPaidGateTests(TestCase):
    def _create_fixture(self, *, is_paid_in_full: bool):
        user = User.objects.create_user(
            username="sponsor@example.com",
            email="sponsor@example.com",
            password="pass1234",
        )
        company = Company.objects.create(
            salesforce_id="company-sf-1",
            name="Sponsor Co",
            company_type=Company.TYPE_SPONSOR,
        )
        sponsor_company = SponsorCompany.objects.create(company=company)
        SponsorCompanyUser.objects.create(
            user=user,
            sponsor_company=sponsor_company,
            role=SponsorCompanyUser.ROLE_OWNER,
            is_active=True,
        )
        conference = Conference.objects.create(
            salesforce_id="conf-sf-1",
            name="Conference",
            start_date="2026-05-01",
            end_date="2026-05-01",
            status=Conference.STATUS_ACTIVE,
        )
        ConferenceSponsorship.objects.create(
            salesforce_id="sponsorship-sf-1",
            conference=conference,
            sponsor_company=sponsor_company,
            status=ConferenceSponsorship.STATUS_ACTIVE,
            is_paid_in_full=is_paid_in_full,
        )
        return user, conference

    def test_unpaid_sponsor_cannot_open_conference(self):
        user, conference = self._create_fixture(is_paid_in_full=False)
        self.assertFalse(sponsor_user_can_access_conference(user, conference))

    def test_paid_sponsor_can_open_conference(self):
        user, conference = self._create_fixture(is_paid_in_full=True)
        self.assertTrue(sponsor_user_can_access_conference(user, conference))
