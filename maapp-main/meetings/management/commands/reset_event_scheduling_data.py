from django.core.management.base import BaseCommand, CommandError
from django.db import transaction
from django.db.models import Count

from conferences.models import Conference, ConferenceSponsorship
from delegates.models import ConferenceDelegate, Delegate
from meetings.models import (
    DelegateSlotBlock,
    Meeting,
    RankingSubmission,
    ScheduleRun,
    SponsorSlotBlock,
)


class Command(BaseCommand):
    help = (
        "Reset scheduling-related data for one conference: generated meetings, "
        "schedule runs, rankings, slot blocks, and conference delegates."
    )

    def add_arguments(self, parser):
        parser.add_argument("conference_id", type=str, help="Conference UUID")
        parser.add_argument(
            "--delete-orphan-delegates",
            action="store_true",
            help=(
                "Also delete Delegate records that become unused by any conference after "
                "conference delegate cleanup."
            ),
        )
        parser.add_argument(
            "--dry-run",
            action="store_true",
            help="Show what would be deleted without applying changes.",
        )

    @transaction.atomic
    def handle(self, *args, **options):
        conference_id = options["conference_id"]
        delete_orphans = options["delete_orphan_delegates"]
        dry_run = options["dry_run"]

        conference = Conference.objects.filter(id=conference_id).first()
        if not conference:
            raise CommandError("Conference not found.")

        sponsorship_ids = list(
            ConferenceSponsorship.objects.filter(conference=conference).values_list(
                "id", flat=True
            )
        )
        conference_delegate_qs = ConferenceDelegate.objects.filter(conference=conference)
        conference_delegate_ids = list(
            conference_delegate_qs.values_list("id", flat=True)
        )
        delegate_ids = list(
            conference_delegate_qs.values_list("delegate_id", flat=True).distinct()
        )

        counts = {
            "meetings": Meeting.objects.filter(slot__conference=conference).count(),
            "schedule_runs": ScheduleRun.objects.filter(conference=conference).count(),
            "ranking_submissions": RankingSubmission.objects.filter(
                conference_sponsorship_id__in=sponsorship_ids
            ).count(),
            "sponsor_slot_blocks": SponsorSlotBlock.objects.filter(
                conference_sponsorship_id__in=sponsorship_ids
            ).count(),
            "delegate_slot_blocks": DelegateSlotBlock.objects.filter(
                conference_delegate_id__in=conference_delegate_ids
            ).count(),
            "conference_delegates": len(conference_delegate_ids),
        }

        orphan_delegate_ids = []
        if delete_orphans and delegate_ids:
            orphan_delegate_ids = list(
                Delegate.objects.filter(id__in=delegate_ids)
                .annotate(conference_count=Count("conference_delegates"))
                .filter(conference_count=1, conference_delegates__conference=conference)
                .values_list("id", flat=True)
            )
            counts["orphan_delegates"] = len(orphan_delegate_ids)

        self.stdout.write(f"Conference: {conference.id} | {conference.name}")
        for key, value in counts.items():
            self.stdout.write(f" - {key}: {value}")

        if dry_run:
            self.stdout.write(self.style.WARNING("Dry run only. No data deleted."))
            transaction.set_rollback(True)
            return

        Meeting.objects.filter(slot__conference=conference).delete()
        ScheduleRun.objects.filter(conference=conference).delete()
        RankingSubmission.objects.filter(
            conference_sponsorship_id__in=sponsorship_ids
        ).delete()
        SponsorSlotBlock.objects.filter(
            conference_sponsorship_id__in=sponsorship_ids
        ).delete()
        DelegateSlotBlock.objects.filter(
            conference_delegate_id__in=conference_delegate_ids
        ).delete()
        conference_delegate_qs.delete()

        if delete_orphans and orphan_delegate_ids:
            Delegate.objects.filter(id__in=orphan_delegate_ids).delete()

        self.stdout.write(self.style.SUCCESS("Reset completed."))
