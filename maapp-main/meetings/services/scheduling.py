from collections import defaultdict
from dataclasses import dataclass
from datetime import UTC, datetime, time, timedelta

from django.db import transaction
from django.db.models import Max

from conferences.models import ConferenceSchedulingSettings, ConferenceSponsorship
from delegates.models import ConferenceDelegate
from meetings.models import (
    DelegateSlotBlock,
    Meeting,
    MeetingSlot,
    RankingSubmission,
    ScheduleRun,
    SponsorSlotBlock,
)


class SchedulingError(Exception):
    pass


@dataclass(frozen=True)
class RankedPreference:
    conference_sponsorship_id: str
    delegate_id: str
    rank: int
    sponsor_priority: int


SPONSORSHIP_NAME_PRIORITY = {
    "platinum": 4,
    "gold": 3,
    "silver": 2,
    "bronze": 1,
}
REQUIRED_MEETING_LENGTH_MINUTES = 30
MINIMUM_BREAK_MINUTES = 5
TWO_DAY_PRESET_WINDOWS = {
    ConferenceSchedulingSettings.TWO_DAY_OPTION_1: (
        (time(10, 0), time(15, 0)),
        (time(9, 0), time(14, 0)),
    ),
    ConferenceSchedulingSettings.TWO_DAY_OPTION_2: (
        (time(9, 30), time(15, 30)),
        (time(9, 0), time(14, 30)),
    ),
    ConferenceSchedulingSettings.TWO_DAY_OPTION_3: (
        (time(10, 0), time(16, 0)),
        (time(9, 0), time(15, 0)),
    ),
    ConferenceSchedulingSettings.TWO_DAY_OPTION_4: (
        (time(11, 0), time(16, 0)),
        (time(9, 30), time(14, 30)),
    ),
    ConferenceSchedulingSettings.TWO_DAY_OPTION_5: (
        (time(10, 30), time(16, 30)),
        (time(9, 30), time(15, 0)),
    ),
}


def _sponsor_priority(conference_sponsorship: ConferenceSponsorship) -> int:
    if conference_sponsorship.sponsorship_level_id:
        return conference_sponsorship.sponsorship_level.priority
    name = (conference_sponsorship.sponsorship_level_name or "").strip().lower()
    return SPONSORSHIP_NAME_PRIORITY.get(name, 0)


def _validate_generation_preconditions(conference):
    settings, _ = ConferenceSchedulingSettings.objects.get_or_create(
        conference=conference
    )
    _ensure_settings_timezone(conference, settings)
    if settings.meeting_length_minutes != REQUIRED_MEETING_LENGTH_MINUTES:
        raise SchedulingError(
            f"Meeting length must be {REQUIRED_MEETING_LENGTH_MINUTES} minutes for schedule generation."
        )

    slots = get_or_create_active_slots(conference, settings)
    _validate_slot_timing(slots)

    sponsorships = list(
        ConferenceSponsorship.objects.filter(
            conference=conference, status=ConferenceSponsorship.STATUS_ACTIVE
        ).select_related("sponsorship_level")
    )
    if not sponsorships:
        raise SchedulingError("No active sponsors found for this event.")

    submitted_rankings = {
        submission.conference_sponsorship_id: submission
        for submission in RankingSubmission.objects.filter(
            conference_sponsorship__in=sponsorships,
            status=RankingSubmission.STATUS_SUBMITTED,
        )
        .select_related("conference_sponsorship__sponsorship_level")
        .prefetch_related("items")
    }
    missing = [s for s in sponsorships if s.id not in submitted_rankings]
    if missing:
        raise SchedulingError(
            f"All sponsor rankings must be submitted first. Missing: {len(missing)} sponsor(s)."
        )

    conference_delegates = list(
        ConferenceDelegate.objects.filter(conference=conference)
        .exclude(status=ConferenceDelegate.STATUS_CANCELLED)
        .select_related("delegate")
    )
    if not conference_delegates:
        raise SchedulingError("No active delegates found for this event.")

    return settings, slots, sponsorships, submitted_rankings, conference_delegates


def _validate_slot_timing(slots):
    min_break = timedelta(minutes=MINIMUM_BREAK_MINUTES)
    expected_duration = timedelta(minutes=REQUIRED_MEETING_LENGTH_MINUTES)

    previous_slot = None
    for slot in slots:
        slot_duration = slot.ends_at - slot.starts_at
        if slot_duration != expected_duration:
            raise SchedulingError(
                f"Slot {slot.slot_index} must be exactly {REQUIRED_MEETING_LENGTH_MINUTES} minutes."
            )

        if previous_slot:
            break_duration = slot.starts_at - previous_slot.ends_at
            if break_duration < min_break:
                raise SchedulingError(
                    "Minimum 5-minute break is required between consecutive meeting slots."
                )
        previous_slot = slot


def get_or_create_active_slots(conference, settings=None):
    if settings is None:
        settings, _ = ConferenceSchedulingSettings.objects.get_or_create(
            conference=conference
        )
    _ensure_settings_timezone(conference, settings)
    total_days = (conference.end_date - conference.start_date).days + 1
    if total_days == 2 and (
        settings.two_day_time_option
        == ConferenceSchedulingSettings.TWO_DAY_OPTION_DEFAULT
    ):
        raise SchedulingError(
            "For 2-day events, set two_day_time_option (option_1..option_5)."
        )
    if total_days != 2 and (
        settings.two_day_time_option
        != ConferenceSchedulingSettings.TWO_DAY_OPTION_DEFAULT
    ):
        raise SchedulingError(
            "Two-day time option is only valid for events that are exactly 2 days."
        )

    slots = list(
        MeetingSlot.objects.filter(conference=conference, is_active=True).order_by(
            "starts_at", "slot_index"
        )
    )
    if slots:
        try:
            _validate_slots_match_config(conference, settings, slots)
        except SchedulingError:
            # Heal stale slots after settings changes (admin/API) when no active meetings exist.
            if Meeting.objects.filter(slot__conference=conference).exclude(
                status=Meeting.STATUS_CANCELLED
            ).exists():
                return slots
            return regenerate_slots_for_conference(conference=conference, settings=settings)
        return slots

    if conference.end_date < conference.start_date:
        raise SchedulingError("Conference end date must be on or after start date.")

    slot_duration = timedelta(minutes=settings.meeting_length_minutes)
    slot_step = slot_duration + timedelta(minutes=MINIMUM_BREAK_MINUTES)
    next_slot_index = (
        MeetingSlot.objects.filter(conference=conference).aggregate(
            max_index=Max("slot_index")
        )["max_index"]
        or 0
    ) + 1

    generated_slots = []
    current_day = conference.start_date
    day_idx = 0
    while current_day <= conference.end_date:
        day_start_time, day_end_time = _resolve_day_window(settings, day_idx)
        if day_end_time <= day_start_time:
            raise SchedulingError(
                "Scheduling window is invalid: meeting_day_end must be after meeting_day_start."
            )

        # Persist slots in UTC with exact wall-clock hours from settings.
        day_start = datetime.combine(current_day, day_start_time, tzinfo=UTC)
        day_end = datetime.combine(current_day, day_end_time, tzinfo=UTC)
        current_start = day_start
        while current_start + slot_duration <= day_end:
            generated_slots.append(
                MeetingSlot(
                    conference=conference,
                    slot_index=next_slot_index,
                    starts_at=current_start,
                    ends_at=current_start + slot_duration,
                    is_active=True,
                )
            )
            next_slot_index += 1
            current_start = current_start + slot_step
        current_day = current_day + timedelta(days=1)
        day_idx += 1

    if not generated_slots:
        raise SchedulingError(
            "No active meeting slots found for this event and default slot generation produced zero slots."
        )

    MeetingSlot.objects.bulk_create(generated_slots)
    return list(
        MeetingSlot.objects.filter(conference=conference, is_active=True).order_by(
            "starts_at", "slot_index"
        )
    )


def regenerate_slots_for_conference(conference, settings=None):
    if settings is None:
        settings, _ = ConferenceSchedulingSettings.objects.get_or_create(
            conference=conference
        )
    _ensure_settings_timezone(conference, settings)

    if Meeting.objects.filter(slot__conference=conference).exclude(
        status=Meeting.STATUS_CANCELLED
    ).exists():
        raise SchedulingError(
            "Cannot regenerate slots while active meetings exist. Reset schedule first."
        )

    SponsorSlotBlock.objects.filter(slot__conference=conference).delete()
    DelegateSlotBlock.objects.filter(slot__conference=conference).delete()
    MeetingSlot.objects.filter(conference=conference).delete()

    return get_or_create_active_slots(conference=conference, settings=settings)


def _resolve_day_window(settings: ConferenceSchedulingSettings, day_index: int):
    if settings.two_day_time_option == ConferenceSchedulingSettings.TWO_DAY_OPTION_DEFAULT:
        return settings.meeting_day_start, settings.meeting_day_end
    windows = TWO_DAY_PRESET_WINDOWS.get(settings.two_day_time_option)
    if windows is None:
        return settings.meeting_day_start, settings.meeting_day_end
    if day_index >= len(windows):
        return settings.meeting_day_start, settings.meeting_day_end
    return windows[day_index]


def _validate_slots_match_config(conference, settings, slots):
    expected_days = (conference.end_date - conference.start_date).days + 1
    day_to_slots = defaultdict(list)
    for slot in slots:
        day_to_slots[slot.starts_at.date()].append(slot)

    if len(day_to_slots) != expected_days:
        raise SchedulingError(
            "Existing slots do not match event day count. Reset slots and regenerate."
        )

    sorted_days = sorted(day_to_slots.keys())
    for idx, day in enumerate(sorted_days):
        expected_start, expected_end = _resolve_day_window(settings, idx)
        day_slots = sorted(day_to_slots[day], key=lambda item: item.starts_at)
        first_start = day_slots[0].starts_at.timetz().replace(tzinfo=None)
        if first_start != expected_start:
            raise SchedulingError(
                "Existing slots do not match selected time window settings. "
                "Reset slots and regenerate."
            )
        if day_slots[-1].ends_at.timetz().replace(tzinfo=None) > expected_end:
            raise SchedulingError(
                "Existing slots exceed selected day end time. Reset slots and regenerate."
            )


def _ensure_settings_timezone(conference, settings):
    if not settings.timezone:
        settings.timezone = conference.timezone or "UTC"
        settings.save(update_fields=["timezone"])
    if conference.timezone != settings.timezone:
        conference.timezone = settings.timezone
        conference.save(update_fields=["timezone"])


def generate_schedule_for_conference(conference, generated_by):
    (
        settings,
        slots,
        sponsorships,
        submitted_rankings,
        conference_delegates,
    ) = _validate_generation_preconditions(conference)

    # Regeneration support: preserve history by cancelling prior generated meetings,
    # but prevent replacing manual meetings silently.
    manual_meetings_exist = Meeting.objects.filter(
        slot__conference=conference,
        source=Meeting.SOURCE_MANUAL,
    ).exclude(status=Meeting.STATUS_CANCELLED).exists()
    if manual_meetings_exist:
        raise SchedulingError(
            "Active manual meetings exist for this event. Cancel manual meetings before regenerating."
        )
    Meeting.objects.filter(
        slot__conference=conference,
        source=Meeting.SOURCE_GENERATED,
    ).exclude(status=Meeting.STATUS_CANCELLED).update(status=Meeting.STATUS_CANCELLED)

    delegate_caps = {
        item.delegate_id: (
            item.max_meetings_override or settings.default_max_meetings_per_delegate
        )
        for item in conference_delegates
    }
    sponsor_caps = {
        sponsor.id: sponsor.max_meetings_override
        or settings.default_max_meetings_per_sponsor
        for sponsor in sponsorships
    }

    sponsor_blocked_slots = defaultdict(set)
    for sponsorship_id, slot_id in SponsorSlotBlock.objects.filter(
        conference_sponsorship__in=sponsorships, slot__conference=conference
    ).values_list("conference_sponsorship_id", "slot_id"):
        sponsor_blocked_slots[sponsorship_id].add(slot_id)

    delegate_blocked_slots = defaultdict(set)
    for delegate_id, slot_id in DelegateSlotBlock.objects.filter(
        conference_delegate__conference=conference, slot__conference=conference
    ).values_list("conference_delegate__delegate_id", "slot_id"):
        delegate_blocked_slots[delegate_id].add(slot_id)

    ranked_preferences = []
    for submission in submitted_rankings.values():
        sponsor_id = submission.conference_sponsorship_id
        priority = _sponsor_priority(submission.conference_sponsorship)
        for item in submission.items.all():
            if item.delegate_id not in delegate_caps:
                continue
            ranked_preferences.append(
                RankedPreference(
                    conference_sponsorship_id=sponsor_id,
                    delegate_id=item.delegate_id,
                    rank=item.rank,
                    sponsor_priority=priority,
                )
            )

    ranked_preferences.sort(
        key=lambda value: (
            value.rank,
            -value.sponsor_priority,
            str(value.conference_sponsorship_id),
            str(value.delegate_id),
        )
    )

    sponsor_slot_usage = defaultdict(set)
    delegate_slot_usage = defaultdict(set)
    sponsor_meeting_counts = defaultdict(int)
    delegate_meeting_counts = defaultdict(int)
    sponsor_day_counts = defaultdict(lambda: defaultdict(int))
    delegate_day_counts = defaultdict(lambda: defaultdict(int))
    sponsor_day_positions = defaultdict(lambda: defaultdict(set))
    delegate_day_positions = defaultdict(lambda: defaultdict(set))
    paired = set()
    generated_meetings = []
    slot_day_key, slot_day_pos = _build_slot_position_index(slots)

    for preference in ranked_preferences:
        sponsor_id = preference.conference_sponsorship_id
        delegate_id = preference.delegate_id

        if sponsor_meeting_counts[sponsor_id] >= sponsor_caps[sponsor_id]:
            continue
        if delegate_meeting_counts[delegate_id] >= delegate_caps[delegate_id]:
            continue
        if (sponsor_id, delegate_id) in paired:
            continue

        best_slot = None
        best_score = None
        for slot in slots:
            slot_id = slot.id
            if slot_id in sponsor_blocked_slots[sponsor_id]:
                continue
            if slot_id in delegate_blocked_slots[delegate_id]:
                continue
            if slot_id in sponsor_slot_usage[sponsor_id]:
                continue
            if slot_id in delegate_slot_usage[delegate_id]:
                continue

            score = _slot_score(
                slot=slot,
                slot_day_key=slot_day_key,
                slot_day_pos=slot_day_pos,
                sponsor_id=sponsor_id,
                delegate_id=delegate_id,
                sponsor_day_counts=sponsor_day_counts,
                delegate_day_counts=delegate_day_counts,
                sponsor_day_positions=sponsor_day_positions,
                delegate_day_positions=delegate_day_positions,
            )
            if best_score is None or score < best_score:
                best_score = score
                best_slot = slot

        if best_slot is None:
            continue

        slot_id = best_slot.id
        generated_meetings.append(
            Meeting(
                slot=best_slot,
                delegate_id=delegate_id,
                conference_sponsorship_id=sponsor_id,
                source=Meeting.SOURCE_GENERATED,
                status=Meeting.STATUS_DRAFT,
                rank_used=preference.rank,
                sponsor_level_priority_used=preference.sponsor_priority,
                created_by=generated_by,
            )
        )
        sponsor_slot_usage[sponsor_id].add(slot_id)
        delegate_slot_usage[delegate_id].add(slot_id)
        sponsor_meeting_counts[sponsor_id] += 1
        delegate_meeting_counts[delegate_id] += 1
        day_key = slot_day_key[slot_id]
        day_pos = slot_day_pos[slot_id]
        sponsor_day_counts[sponsor_id][day_key] += 1
        delegate_day_counts[delegate_id][day_key] += 1
        sponsor_day_positions[sponsor_id][day_key].add(day_pos)
        delegate_day_positions[delegate_id][day_key].add(day_pos)
        paired.add((sponsor_id, delegate_id))

    with transaction.atomic():
        schedule_run = ScheduleRun.objects.create(
            conference=conference,
            status=ScheduleRun.STATUS_GENERATED,
            generated_by=generated_by,
            parameters={
                "total_ranked_preferences": len(ranked_preferences),
                "generated_meetings": len(generated_meetings),
                "active_slots": len(slots),
            },
        )
        for meeting in generated_meetings:
            meeting.schedule_run = schedule_run
        Meeting.objects.bulk_create(generated_meetings)

    return schedule_run


def _build_slot_position_index(slots):
    slot_day_key = {}
    slot_day_pos = {}
    per_day = defaultdict(list)
    for slot in slots:
        day_key = slot.starts_at.date().isoformat()
        per_day[day_key].append(slot)
        slot_day_key[slot.id] = day_key

    for day_key, day_slots in per_day.items():
        day_slots.sort(key=lambda item: (item.starts_at, item.slot_index))
        for idx, slot in enumerate(day_slots):
            slot_day_pos[slot.id] = idx

    return slot_day_key, slot_day_pos


def _slot_score(
    *,
    slot,
    slot_day_key,
    slot_day_pos,
    sponsor_id,
    delegate_id,
    sponsor_day_counts,
    delegate_day_counts,
    sponsor_day_positions,
    delegate_day_positions,
):
    day_key = slot_day_key[slot.id]
    day_pos = slot_day_pos[slot.id]

    sponsor_day_load = sponsor_day_counts[sponsor_id][day_key]
    delegate_day_load = delegate_day_counts[delegate_id][day_key]

    sponsor_prev = sponsor_day_positions[sponsor_id][day_key]
    delegate_prev = delegate_day_positions[delegate_id][day_key]
    sponsor_adjacent = int(day_pos - 1 in sponsor_prev) + int(day_pos + 1 in sponsor_prev)
    delegate_adjacent = int(day_pos - 1 in delegate_prev) + int(day_pos + 1 in delegate_prev)

    # Prefer distribution across days and reduce direct back-to-back chains.
    return (
        sponsor_day_load * 100
        + delegate_day_load * 100
        + sponsor_adjacent * 30
        + delegate_adjacent * 30
        + day_pos
    )
