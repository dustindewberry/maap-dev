from datetime import date

from django.test import TestCase

from companies.models import Company, SponsorCompany
from conferences.models import Conference, ConferenceSponsorship
from delegates.models import ConferenceDelegate, Delegate
from meetings.models import Meeting, RankingItem, RankingSubmission
from meetings.services import SchedulingError, generate_schedule_for_conference


class ScheduleRegenerationTests(TestCase):
    def _build_generation_fixture(self):
        conference = Conference.objects.create(
            salesforce_id="conf-sf-1",
            name="Conference One",
            code="CONF1",
            start_date=date(2026, 1, 10),
            end_date=date(2026, 1, 10),
            status=Conference.STATUS_ACTIVE,
        )
        sponsor_company_base = Company.objects.create(
            salesforce_id="acc-sf-1",
            name="Sponsor Co",
            company_type=Company.TYPE_SPONSOR,
        )
        sponsor_company = SponsorCompany.objects.create(company=sponsor_company_base)
        sponsorship = ConferenceSponsorship.objects.create(
            salesforce_id="sponsorship-sf-1",
            conference=conference,
            sponsor_company=sponsor_company,
            sponsorship_level_name="gold",
            status=ConferenceSponsorship.STATUS_ACTIVE,
        )

        delegate_company = Company.objects.create(
            salesforce_id="acc-sf-2",
            name="Delegate Co",
            company_type=Company.TYPE_ASSEMBLY,
        )
        delegate = Delegate.objects.create(
            salesforce_id="delegate-sf-1",
            company=delegate_company,
            first_name="Ada",
            last_name="Lovelace",
            email="ada@example.com",
        )
        ConferenceDelegate.objects.create(
            conference=conference,
            delegate=delegate,
            status=ConferenceDelegate.STATUS_CONFIRMED,
        )

        submission = RankingSubmission.objects.create(
            conference_sponsorship=sponsorship,
            status=RankingSubmission.STATUS_SUBMITTED,
        )
        RankingItem.objects.create(submission=submission, delegate=delegate, rank=1)
        return conference, sponsorship, delegate

    def test_generate_schedule_can_regenerate_and_cancel_previous_generated(self):
        conference, sponsorship, delegate = self._build_generation_fixture()

        first_run = generate_schedule_for_conference(conference=conference, generated_by=None)
        second_run = generate_schedule_for_conference(conference=conference, generated_by=None)

        self.assertNotEqual(first_run.id, second_run.id)

        active_meetings = Meeting.objects.filter(slot__conference=conference).exclude(
            status=Meeting.STATUS_CANCELLED
        )
        self.assertEqual(active_meetings.count(), 1)
        active = active_meetings.get()
        self.assertEqual(active.schedule_run_id, second_run.id)
        self.assertEqual(active.source, Meeting.SOURCE_GENERATED)
        self.assertEqual(active.conference_sponsorship_id, sponsorship.id)
        self.assertEqual(active.delegate_id, delegate.id)

        cancelled_from_first_run = Meeting.objects.filter(
            slot__conference=conference,
            schedule_run=first_run,
            status=Meeting.STATUS_CANCELLED,
        ).count()
        self.assertEqual(cancelled_from_first_run, 1)

    def test_generate_schedule_rejects_regeneration_when_manual_meetings_exist(self):
        conference, sponsorship, delegate = self._build_generation_fixture()
        slots = conference.meeting_slots.all()
        if not slots.exists():
            # Slot creation happens lazily during generation; use first run to seed slots.
            generate_schedule_for_conference(conference=conference, generated_by=None)
            Meeting.objects.filter(slot__conference=conference).update(
                status=Meeting.STATUS_CANCELLED
            )
            slots = conference.meeting_slots.all()

        Meeting.objects.create(
            slot=slots.order_by("starts_at", "slot_index").first(),
            delegate=delegate,
            conference_sponsorship=sponsorship,
            source=Meeting.SOURCE_MANUAL,
            status=Meeting.STATUS_DRAFT,
        )

        with self.assertRaises(SchedulingError):
            generate_schedule_for_conference(conference=conference, generated_by=None)
