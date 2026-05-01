import random

from django.db import transaction
from django.utils import timezone

from conferences.models import ConferenceSponsorship
from delegates.models import ConferenceDelegate
from meetings.models import RankingItem, RankingSubmission


class RandomRankingGenerationError(Exception):
    pass


@transaction.atomic
def generate_random_rankings_for_conference(
    *,
    conference,
    seed=None,
    target_status=RankingSubmission.STATUS_SUBMITTED,
    max_rank=None,
    replace_existing=True,
):
    allowed_statuses = {choice[0] for choice in RankingSubmission.STATUS_CHOICES}
    if target_status not in allowed_statuses:
        raise RandomRankingGenerationError("Invalid ranking status.")

    sponsorships = list(
        ConferenceSponsorship.objects.filter(
            conference=conference,
            status=ConferenceSponsorship.STATUS_ACTIVE,
        ).order_by("created_at")
    )
    if not sponsorships:
        raise RandomRankingGenerationError("No active sponsors found for this conference.")

    delegate_ids = list(
        ConferenceDelegate.objects.filter(conference=conference)
        .exclude(status=ConferenceDelegate.STATUS_CANCELLED)
        .values_list("delegate_id", flat=True)
        .distinct()
    )
    if not delegate_ids:
        raise RandomRankingGenerationError("No active delegates found for this conference.")

    if max_rank is not None and max_rank < 1:
        raise RandomRankingGenerationError("max_rank must be >= 1.")

    rank_limit = len(delegate_ids) if max_rank is None else min(max_rank, len(delegate_ids))
    if rank_limit < 1:
        raise RandomRankingGenerationError("Not enough delegates to generate rankings.")

    rng = random.Random(seed)
    now = timezone.now()

    generated = 0
    skipped = 0
    for sponsorship in sponsorships:
        submission, created = RankingSubmission.objects.get_or_create(
            conference_sponsorship=sponsorship
        )
        if not created and not replace_existing:
            skipped += 1
            continue

        if not created and replace_existing:
            submission.items.all().delete()

        pool = delegate_ids[:]
        rng.shuffle(pool)
        ranked_delegate_ids = pool[:rank_limit]

        items = [
            RankingItem(
                submission=submission,
                delegate_id=delegate_id,
                rank=rank,
            )
            for rank, delegate_id in enumerate(ranked_delegate_ids, start=1)
        ]
        RankingItem.objects.bulk_create(items)

        submission.status = target_status
        if target_status == RankingSubmission.STATUS_SUBMITTED:
            submission.submitted_at = now
        else:
            submission.submitted_at = None
        submission.submitted_by = None
        submission.save(update_fields=["status", "submitted_at", "submitted_by"])
        generated += 1

    return {
        "generated": generated,
        "skipped": skipped,
        "rank_limit": rank_limit,
        "active_sponsor_count": len(sponsorships),
        "active_delegate_count": len(delegate_ids),
    }
