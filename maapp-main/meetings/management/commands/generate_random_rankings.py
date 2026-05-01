from django.core.management.base import BaseCommand, CommandError

from conferences.models import Conference
from meetings.models import RankingSubmission
from meetings.services import (
    RandomRankingGenerationError,
    generate_random_rankings_for_conference,
)


class Command(BaseCommand):
    help = (
        "Generate random rankings for all active sponsors in one event. "
        "Useful for schedule generation tests."
    )

    def add_arguments(self, parser):
        parser.add_argument(
            "conference_id",
            type=str,
            help="Conference UUID.",
        )
        parser.add_argument(
            "--seed",
            type=int,
            default=None,
            help="Optional random seed for deterministic output.",
        )
        parser.add_argument(
            "--status",
            type=str,
            choices=[choice[0] for choice in RankingSubmission.STATUS_CHOICES],
            default=RankingSubmission.STATUS_SUBMITTED,
            help="Ranking status to assign after generation.",
        )
        parser.add_argument(
            "--max-rank",
            type=int,
            default=None,
            help="Optional number of ranked delegates per sponsor.",
        )
        parser.add_argument(
            "--no-replace",
            action="store_true",
            help="Do not overwrite existing rankings.",
        )

    def handle(self, *args, **options):
        conference_id = options["conference_id"]
        seed = options["seed"]
        target_status = options["status"]
        max_rank = options["max_rank"]
        replace_existing = not options["no_replace"]

        conference = Conference.objects.filter(id=conference_id).first()
        if not conference:
            raise CommandError("Conference not found.")

        try:
            result = generate_random_rankings_for_conference(
                conference=conference,
                seed=seed,
                target_status=target_status,
                max_rank=max_rank,
                replace_existing=replace_existing,
            )
        except RandomRankingGenerationError as exc:
            if max_rank is not None and max_rank < 1:
                raise CommandError("--max-rank must be >= 1.") from exc
            raise CommandError(str(exc)) from exc

        self.stdout.write(
            self.style.SUCCESS(
                "Generated rankings for "
                f"{result['generated']} sponsor(s), skipped {result['skipped']}, "
                f"delegates ranked per sponsor: {result['rank_limit']}."
            )
        )
