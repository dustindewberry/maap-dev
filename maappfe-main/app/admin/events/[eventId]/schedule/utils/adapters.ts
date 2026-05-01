import type { TimeSlot, Participant } from "../types";
import type { EventDelegate, EventSponsor } from "../../EventDataContext";

// API Slot type from ScheduleClient
type ApiSlot = {
  id: string;
  slot_index: number;
  starts_at: string;
  ends_at: string;
  is_active: boolean;
  slot_type?: "standard" | "manual_override";
  is_generation_eligible?: boolean;
};

// API Meeting type from ScheduleClient
type ApiMeeting = {
  id: string;
  schedule_run: string | null;
  slot: ApiSlot;
  delegate: string;
  delegate_name: string;
  conference_sponsorship: string;
  sponsor_company_name: string;
  source: "generated" | "manual";
  status: "draft" | "confirmed" | "cancelled";
  rank_used: number | null;
  sponsor_level_priority_used: number | null;
  created_at: string;
  updated_at: string;
};

// StoredMeeting format expected by layout components
export interface StoredMeeting {
  id: string;
  timeSlotId: string;
  delegateId: string;
  sponsorId: string;
  time: string;
  status: string;
  createdAt: string;
}

// Re-export TimeSlot for convenience
export type { TimeSlot } from "../types";

// Convert API slot to TimeSlot format
function parseUtcDateTimeParts(value: string): {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
} {
  if (!value) {
    return { year: 1970, month: 1, day: 1, hour: 0, minute: 0 };
  }

  let timePart = value;
  let datePart = "";
  const tIndex = value.indexOf("T");
  if (tIndex >= 0) {
    datePart = value.slice(0, tIndex);
    timePart = value.slice(tIndex + 1);
  } else {
    const spaceIndex = value.indexOf(" ");
    if (spaceIndex >= 0) {
      datePart = value.slice(0, spaceIndex);
      timePart = value.slice(spaceIndex + 1);
    }
  }

  timePart = timePart.replace("Z", "");
  const plusIndex = timePart.indexOf("+");
  const minusIndex = timePart.indexOf("-");
  const tzIndexCandidates = [plusIndex, minusIndex].filter((i) => i > 0).sort((a, b) => a - b);
  if (tzIndexCandidates.length > 0) {
    timePart = timePart.slice(0, tzIndexCandidates[0]);
  }

  const [hh, mm] = timePart.split(":");
  const hour = Number(hh);
  const minute = Number(mm);

  let year = 1970;
  let month = 1;
  let day = 1;
  const dateMatch = datePart.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (dateMatch) {
    year = Number(dateMatch[1]);
    month = Number(dateMatch[2]);
    day = Number(dateMatch[3]);
  }

  if (
    Number.isFinite(year) &&
    Number.isFinite(month) &&
    Number.isFinite(day) &&
    Number.isFinite(hour) &&
    Number.isFinite(minute)
  ) {
    return { year, month, day, hour, minute };
  }

  const d = new Date(value);
  if (!Number.isNaN(d.getTime())) {
    return {
      year: d.getUTCFullYear(),
      month: d.getUTCMonth() + 1,
      day: d.getUTCDate(),
      hour: d.getUTCHours(),
      minute: d.getUTCMinutes(),
    };
  }

  return { year: 1970, month: 1, day: 1, hour: 0, minute: 0 };
}

export function apiSlotToTimeSlot(slot: ApiSlot, _timezone?: string): TimeSlot {
  const { year, month, day, hour, minute } = parseUtcDateTimeParts(slot.starts_at);

  const period = hour >= 12 ? "PM" : "AM";
  const displayHour = hour > 12 ? hour - 12 : hour === 0 ? 12 : hour;
  const date = `${year.toString().padStart(4, "0")}-${month
    .toString()
    .padStart(2, "0")}-${day.toString().padStart(2, "0")}`;
  const time = `${date} ${displayHour}:${minute.toString().padStart(2, "0")} ${period}`;
  const sortKey = Date.UTC(year, month - 1, day, hour, minute);

  return {
    id: slot.id,
    time,
    hour,
    minute,
    date,
    sortKey,
    slotType: slot.slot_type,
    isManualOverride: slot.slot_type === "manual_override",
  };
}

// Convert API meeting to StoredMeeting format
export function apiMeetingToStoredMeeting(meeting: ApiMeeting, timeSlot: TimeSlot): StoredMeeting {
  return {
    id: meeting.id,
    timeSlotId: meeting.slot.id,
    delegateId: meeting.delegate,
    sponsorId: meeting.conference_sponsorship,
    time: timeSlot.time,
    status: meeting.status,
    createdAt: meeting.created_at,
  };
}

// Get participants based on view mode
export function getParticipants(
  viewMode: "delegates" | "sponsors",
  delegates: EventDelegate[],
  sponsors: EventSponsor[]
): Participant[] {
  if (viewMode === "delegates") {
    return delegates.map((d) => ({
      id: d.id,
      name: `${d.first_name ?? ""} ${d.last_name ?? ""}`.trim() || "—",
      email: d.email || "",
    }));
  } else {
    return sponsors.map((s) => ({
      id: s.id,
      name: s.sponsor_company?.company?.name || "—",
      email: "", // Sponsors don't have email in the API
    }));
  }
}
