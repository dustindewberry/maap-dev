"use client";

import { useEffect, useMemo, useState } from "react";
import { apiFetch } from "@/lib/apiFetch";
import { useEventData } from "../../events/[eventId]/EventDataContext";
type EventSettings = {
  meeting_day_start: string; // "HH:MM:SS"
  meeting_day_end: string; // "HH:MM:SS"
  meeting_length_minutes: number;
  timezone: string;
  two_day_time_option?: string | null; // "default" | "option_1".."option_5" or null
  default_max_meetings_per_sponsor: number;
  default_max_meetings_per_delegate: number;
  ranking_deadline_at: string | null; // ISO or null
};

function timeToInputValue(t: string) {
  // "11:00:00" -> "11:00"
  if (!t) return "";
  return t.slice(0, 5);
}

function inputValueToTime(v: string) {
  // "11:00" -> "11:00:00"
  if (!v) return "00:00:00";
  return v.length === 5 ? `${v}:00` : v;
}

function isoToLocalInput(iso: string | null) {
  // "2026-03-01T18:00:00Z" -> "YYYY-MM-DDTHH:mm" in local time
  if (!iso) return "";
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(
    d.getHours()
  )}:${pad(d.getMinutes())}`;
}

function localInputToIso(v: string) {
  // "YYYY-MM-DDTHH:mm" -> ISO string
  if (!v) return null;
  return new Date(v).toISOString();
}

function isoToDateInput(iso: string | null | undefined) {
  // "2026-03-01T18:00:00Z" or "2026-03-01" -> "YYYY-MM-DD" for date input
  if (!iso) return "";
  // If already in YYYY-MM-DD format, return as is
  if (/^\d{4}-\d{2}-\d{2}$/.test(iso)) {
    return iso;
  }
  // Otherwise parse as ISO date
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

async function jsonOrEmpty(res: Response) {
  return res.json().catch(() => ({}));
}

// Two-day preset layouts: day 1 and day 2 start/end (HH:MM)
const PRESET_LAYOUTS: Record<
  string,
  { day1: { start: string; end: string }; day2: { start: string; end: string } }
> = {
  option_1: { day1: { start: "10:00", end: "15:00" }, day2: { start: "09:00", end: "14:00" } },
  option_2: { day1: { start: "09:30", end: "15:30" }, day2: { start: "09:00", end: "14:30" } },
  option_3: { day1: { start: "10:00", end: "16:00" }, day2: { start: "09:00", end: "15:00" } },
  option_4: { day1: { start: "11:00", end: "16:00" }, day2: { start: "09:30", end: "14:30" } },
  option_5: { day1: { start: "10:30", end: "16:30" }, day2: { start: "09:30", end: "15:00" } },
};

type MeetingDay = {
  id: string;
  date: string;
  start: string;
  end: string;
  lengthMinutes: number;
};

function getNextDay(dateString: string): string {
  if (!dateString) return "";

  const [y, m, d] = dateString.split("-").map(Number);
  const date = new Date(y, m - 1, d); // LOCAL date, not UTC
  date.setDate(date.getDate() + 1);

  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export default function EventSettingsClient({ eventId }: { eventId: string }) {
  const { event } = useEventData();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [original, setOriginal] = useState<EventSettings | null>(null);

  // form state - meeting days as array
  const [meetingDays, setMeetingDays] = useState<MeetingDay[]>([
    { id: "1", date: "", start: "11:00", end: "16:00", lengthMinutes: 30 },
  ]);
  const [maxMeetingsSponsor, setMaxMeetingsSponsor] = useState<number>(14);
  const [maxMeetingsDelegate, setMaxMeetingsDelegate] = useState<number>(10);
  const [rankingDeadline, setRankingDeadline] = useState<string>(""); // datetime-local string
  const [timezone, setTimezone] = useState<string>("UTC");
  const [twoDayOption, setTwoDayOption] = useState<string>(""); // "default" | "option_1".."option_5" or ""

  async function load() {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch(`/api/events/${eventId}/settings`);
      if (!res.ok) {
        const data = await jsonOrEmpty(res);
        throw new Error(data?.detail || "Failed to load event settings");
      }

      const data: EventSettings = await res.json();
      setOriginal(data);

      // Initialize meeting days from loaded data.
      // For 2-day events/presets, include day 2 immediately so both days are visible.
      const day1Date = event?.start_date ? isoToDateInput(event.start_date) : "";
      const day2Date = day1Date ? getNextDay(day1Date) : "";
      const day1Start = timeToInputValue(data.meeting_day_start);
      const day1End = timeToInputValue(data.meeting_day_end);
      const presetKey = data.two_day_time_option ?? "";
      const presetLayout = presetKey ? PRESET_LAYOUTS[presetKey] : undefined;
      const eventIsTwoDay = Boolean(
        event?.start_date &&
          event?.end_date &&
          event.start_date.slice(0, 10) !== event.end_date.slice(0, 10)
      );

      if (presetLayout || eventIsTwoDay) {
        setMeetingDays([
          {
            id: "1",
            date: day1Date,
            start: day1Start,
            end: day1End,
            lengthMinutes: data.meeting_length_minutes,
          },
          {
            id: "2",
            date: day2Date,
            start: presetLayout?.day2.start ?? day1Start,
            end: presetLayout?.day2.end ?? day1End,
            lengthMinutes: data.meeting_length_minutes,
          },
        ]);
      } else {
        setMeetingDays([
          {
            id: "1",
            date: day1Date,
            start: day1Start,
            end: day1End,
            lengthMinutes: data.meeting_length_minutes,
          },
        ]);
      }

      setMaxMeetingsSponsor(data.default_max_meetings_per_sponsor);
      setMaxMeetingsDelegate(data.default_max_meetings_per_delegate);

      setRankingDeadline(isoToLocalInput(data.ranking_deadline_at));
      setTimezone((data as EventSettings).timezone ?? "UTC");
      setTwoDayOption(data.two_day_time_option ?? "");
    } catch (e: any) {
      setError(e?.message || "Error loading settings");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [eventId, event?.start_date]);

  // Update first meeting day date when event data becomes available
  const eventStartDate = event?.start_date ?? null;
  useEffect(() => {
    if (eventStartDate) {
      const eventDate = isoToDateInput(eventStartDate);
      if (eventDate) {
        setMeetingDays((prev) => {
          if (prev.length > 0 && !prev[0].date) {
            const updated = [...prev];
            updated[0] = { ...updated[0], date: eventDate };
            return updated;
          }
          return prev;
        });
      }
    }
  }, [eventStartDate]);

  // API accepts only these keys (can be fewer, not more)
  const payload = useMemo(() => {
    const firstDay = meetingDays[0] || { start: "11:00", end: "16:00", lengthMinutes: 30 };
    const p: {
      meeting_day_start: string;
      meeting_day_end: string;
      meeting_length_minutes: number;
      timezone: string;
      two_day_time_option: string | null;
      default_max_meetings_per_sponsor: number;
      default_max_meetings_per_delegate: number;
      ranking_deadline_at: string | null;
    } = {
      meeting_day_start: inputValueToTime(firstDay.start),
      meeting_day_end: inputValueToTime(firstDay.end),
      meeting_length_minutes: Number(firstDay.lengthMinutes),
      timezone: timezone || "UTC",
      two_day_time_option: twoDayOption || null,
      default_max_meetings_per_sponsor: Number(maxMeetingsSponsor),
      default_max_meetings_per_delegate: Number(maxMeetingsDelegate),
      ranking_deadline_at: localInputToIso(rankingDeadline),
    };
    return p;
  }, [meetingDays, maxMeetingsSponsor, maxMeetingsDelegate, rankingDeadline, timezone, twoDayOption]);

  const dirty = useMemo(() => {
    if (!original) return false;

    const orig = original as EventSettings;
    const origPayload = {
      meeting_day_start: orig.meeting_day_start,
      meeting_day_end: orig.meeting_day_end,
      meeting_length_minutes: orig.meeting_length_minutes,
      timezone: orig.timezone ?? "UTC",
      default_max_meetings_per_sponsor: orig.default_max_meetings_per_sponsor,
      default_max_meetings_per_delegate: orig.default_max_meetings_per_delegate,
      ranking_deadline_at: orig.ranking_deadline_at,
      two_day_time_option: orig.two_day_time_option ?? null,
    };

    return (
      origPayload.meeting_day_start !== payload.meeting_day_start ||
      origPayload.meeting_day_end !== payload.meeting_day_end ||
      origPayload.meeting_length_minutes !== payload.meeting_length_minutes ||
      origPayload.timezone !== payload.timezone ||
      origPayload.default_max_meetings_per_sponsor !== payload.default_max_meetings_per_sponsor ||
      origPayload.default_max_meetings_per_delegate !== payload.default_max_meetings_per_delegate ||
      (origPayload.ranking_deadline_at ?? null) !== (payload.ranking_deadline_at ?? null) ||
      (origPayload.two_day_time_option ?? null) !== (payload.two_day_time_option ?? null)
    );
  }, [original, payload]);

  const addMeetingDay = () => {
    const lastDay = meetingDays[meetingDays.length - 1];
    const nextDate = lastDay?.date ? getNextDay(lastDay.date) : "";
    const newDay: MeetingDay = {
      id: Date.now().toString(),
      date: nextDate,
      start: lastDay?.start || "11:00",
      end: lastDay?.end || "16:00",
      lengthMinutes: lastDay?.lengthMinutes || 30,
    };
    setMeetingDays([...meetingDays, newDay]);
  };

  const updateMeetingDay = (id: string, updates: Partial<MeetingDay>) => {
    setMeetingDays(
      meetingDays.map((day) => (day.id === id ? { ...day, ...updates } : day))
    );
  };

  const validationError = useMemo(() => {
    // Validate all meeting days
    for (const day of meetingDays) {
      if (!day.start || !day.end) return "Meeting day start/end are required for all days.";
      if (!day.lengthMinutes || day.lengthMinutes <= 0) return "Meeting length must be > 0 for all days.";
      if (day.end <= day.start) return "Meeting day end must be after start for all days.";
    }
    if (maxMeetingsSponsor < 0 || maxMeetingsDelegate < 0) return "Max meetings cannot be negative.";

    // Validate two_day_time_option for 2-day events (when there are 2+ meeting days)
    if (meetingDays.length >= 2) {
      if (!twoDayOption) {
        return "Select a two-day agenda preset for the event.";
      }
    }

    return null;
  }, [meetingDays, maxMeetingsSponsor, maxMeetingsDelegate, twoDayOption]);

  async function save() {
    if (validationError) {
      alert(validationError);
      return;
    }

    setSaving(true);
    try {
      const res = await apiFetch(`/api/events/${eventId}/settings`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      if (!res.ok) {
        const data = await jsonOrEmpty(res);
        throw new Error(data?.detail || "Failed to save settings");
      }

      const updated: EventSettings = await res.json();
      setOriginal(updated);

      // re-sync form with server response - preserve meeting date from event
      const eventDate = event?.start_date ? isoToDateInput(event.start_date) : "";
      setMeetingDays(
        meetingDays.map((day, index) => {
          if (index === 0) {
            // First day uses event start_date
            return {
              ...day,
              date: eventDate || day.date,
              start: timeToInputValue(updated.meeting_day_start),
              end: timeToInputValue(updated.meeting_day_end),
              lengthMinutes: updated.meeting_length_minutes,
            };
          }
          return day;
        })
      );
      setMaxMeetingsSponsor(updated.default_max_meetings_per_sponsor);
      setMaxMeetingsDelegate(updated.default_max_meetings_per_delegate);
      setRankingDeadline(isoToLocalInput(updated.ranking_deadline_at));
      setTimezone((updated as EventSettings).timezone ?? "UTC");
      setTwoDayOption(updated.two_day_time_option ?? "");

      alert("Settings saved.");
    } catch (e: any) {
      if (e?.message === "For 2-day events, set two_day_time_option (option_1..option_5).") {
        alert("Select a two-day agenda preset.");
      } else {
        alert(e?.message || "Error saving settings");
      }
    } finally {
      setSaving(false);
    }
  }

  const isTwoDayEvent = Boolean(
    event?.start_date && event?.end_date && event.start_date.slice(0, 10) !== event.end_date.slice(0, 10)
  );

  return (
    <div className="max-w-7xl">

      {/* {loading && <div className="text-sm text-gray-500">Loading settings…</div>} */}

      {/* Header with Settings title and action buttons - always visible */}
      <div className="flex items-center justify-between gap-4 mb-6">
        <div>
          <h2 className="text-2xl font-semibold text-gray-900">Event Settings</h2>
          {(!twoDayOption || twoDayOption === "default") && <p className="text-sm text-gray-500">Set two-day agenda preset</p>}
        </div>
        <div className="flex items-center gap-3">
          <button
            className={`rounded-full px-4 py-2 text-sm font-medium text-white bg-[#0D5EBF] hover:bg-[#0a4a9f] transition-colors ${
              !saving && !loading && dirty && !validationError ? "" : "opacity-60 cursor-not-allowed"
            }`}
            disabled={saving || loading || !dirty || Boolean(validationError)}
            onClick={save}
            type="button"
          >
            {saving ? "Saving…" : "Save Changes"}
          </button>
        </div>
      </div>

      {/* {error && (
        <div className="card-container p-6 mb-6">
          <div className="text-sm text-red-600 mb-3">{error}</div>
          <button className="underline text-sm" onClick={load}>
            Retry
          </button>
        </div>
      )} */}

      {/* {loading && <div className="text-sm text-gray-500">Loading settings…</div>} */}

        {/* {!loading && !error && ( */}
          {/* Settings form - list in column format */}
         <div className="flex flex-col gap-6">

        {validationError && (
          <div className="mb-4 text-sm text-amber-700">
            {validationError}
          </div>
        )}

        {/* Default Settings Group - Stable */}
        <div className="flex flex-col gap-4 pt-4 border-t border-gray-300">
          {/* Timezone */}
          <div className="flex items-center gap-4">
            <label className="text-sm text-gray-600 w-48 flex-shrink-0">Timezone Label</label>
            <input
              type="text"
              className="w-[40%] rounded-md border border-gray-300 px-3 py-2"
              value={timezone}
              onChange={(e) => setTimezone(e.target.value)}
              placeholder="America/New_York"
            />
            <div className="text-xs text-gray-500">
              Enter the time zone of the event's location (e.g., EST, PST, CET).
            </div>
          </div>

          {/* Two-day agenda preset */}
          <div className="flex items-center gap-4">
            <label className="text-sm text-gray-600 w-48 flex-shrink-0 font-semibold">Two-day agenda preset</label>
            <select
              className="w-[40%] rounded-md border border-gray-300 px-3 py-2"
              value={twoDayOption}
              onChange={(e) => {
                const v = e.target.value;
                setTwoDayOption(v);
                const layout = v && PRESET_LAYOUTS[v];
                if (layout) {
                  const day1Date = event?.start_date ? isoToDateInput(event.start_date) : "";
                  const day2Date = day1Date ? getNextDay(day1Date) : "";
                  const len = meetingDays[0]?.lengthMinutes ?? 30;
                  setMeetingDays([
                    { id: "1", date: day1Date, start: layout.day1.start, end: layout.day1.end, lengthMinutes: len },
                    { id: String(Date.now()), date: day2Date, start: layout.day2.start, end: layout.day2.end, lengthMinutes: len },
                  ]);
                }
              }}
            >
              <option value="default">Select agenda preset</option>
              <option value="option_1">Agenda Option 1 (10:00 AM–3:00 PM, 9:00 AM–2:00 PM)</option>
              <option value="option_2">Agenda Option 2 (9:30 AM–3:30 PM, 9:00 AM–2:30 PM)</option>
              <option value="option_3">Agenda Option 3 (10:00 AM–4:00 PM, 9:00 AM–3:00 PM)</option>
              <option value="option_4">Agenda Option 4 (11:00 AM–4:00 PM, 9:30 AM–2:30 PM)</option>
              <option value="option_5">Agenda Option 5 (10:30 AM–4:30 PM, 9:30 AM–3:00 PM)</option>
            </select>
            <div className="text-xs text-gray-500">
              Preset defines meeting windows for day 1 and day 2. Selecting one auto-fills the layout above.
            </div>
          </div>

          {/* Default max meetings per sponsor */}
          <div className="flex items-center gap-4">
            <label className="text-sm text-gray-600 w-48 flex-shrink-0">Default max meetings per sponsor</label>
            <input
              type="number"
              min={0}
              className="w-[40%] rounded-md border border-gray-300 px-3 py-2"
              value={maxMeetingsSponsor}
              onChange={(e) => setMaxMeetingsSponsor(Number(e.target.value))}
            />
          </div>

          {/* Default max meetings per delegate */}
          <div className="flex items-center gap-4">
            <label className="text-sm text-gray-600 w-48 flex-shrink-0">Default max meetings per delegate</label>
            <input
              type="number"
              min={0}
              className="w-[40%] rounded-md border border-gray-300 px-3 py-2"
              value={maxMeetingsDelegate}
              onChange={(e) => setMaxMeetingsDelegate(Number(e.target.value))}
            />
          </div>

          {/* Ranking deadline */}
          <div className="flex items-center gap-4">
            <label className="text-sm text-gray-600 w-48 flex-shrink-0">Ranking deadline (optional)</label>
            <input
              type="datetime-local"
              className="w-[40%] rounded-md border border-gray-300 px-3 py-2"
              value={rankingDeadline}
              onChange={(e) => setRankingDeadline(e.target.value)}
            />
            <div className="text-xs text-gray-500">
              Enter deadline in UTC (universal time). EST: add 5 hours. EDT: add 4 hours.
            </div>
          </div>
        </div>
        {/* Meeting Days Group */}
        <div className="flex flex-col gap-4">
          {(() => {
            const isTwoDayPreset = Boolean(twoDayOption && PRESET_LAYOUTS[twoDayOption] && meetingDays.length >= 2);
            const isReadOnly = isTwoDayEvent || isTwoDayPreset;
            const readonlyClass = "bg-gray-100 cursor-not-allowed opacity-75";
            return meetingDays.map((day, index) => (
              <div key={day.id} className="flex flex-col gap-4">
                <div className="border-t border-gray-300 pt-4 mt-4"></div>
                {index===0 && <p className="text-sm text-gray-600 max-w-[60%] mb-4">These fields are auto-filled by your agenda preset and event dates from Salesforce. To make changes, update the event in Salesforce or select a different agenda preset above.</p>}
                {/* Meeting date - always read-only (set from event, not editable here) */}
                <div className="flex items-center gap-4">
                  <label className="text-sm text-gray-600 w-48 flex-shrink-0">Meeting date</label>
                  <input
                    type="date"
                    className={`w-[40%] rounded-md border border-gray-300 px-3 py-2 ${readonlyClass}`}
                    value={day.date}
                    readOnly
                    disabled
                    aria-label="Meeting date (from event)"
                  />
                </div>

                {/* Meeting day start - editable only for 1-day; greyed out for 2-day event or preset */}
                <div className="flex items-center gap-4">
                  <label className="text-sm text-gray-600 w-48 flex-shrink-0">Meeting day start</label>
                  <input
                    type="time"
                    className={`w-[40%] rounded-md border border-gray-300 px-3 py-2 ${isReadOnly ? readonlyClass : ""}`}
                    value={day.start}
                    onChange={(e) => updateMeetingDay(day.id, { start: e.target.value })}
                    disabled={isReadOnly}
                    readOnly={isReadOnly}
                  />
                </div>

                {/* Meeting day end - editable only for 1-day; greyed out for 2-day event or preset */}
                <div className="flex items-center gap-4">
                  <label className="text-sm text-gray-600 w-48 flex-shrink-0">Meeting day end</label>
                  <input
                    type="time"
                    className={`w-[40%] rounded-md border border-gray-300 px-3 py-2 ${isReadOnly ? readonlyClass : ""}`}
                    value={day.end}
                    onChange={(e) => updateMeetingDay(day.id, { end: e.target.value })}
                    disabled={isReadOnly}
                    readOnly={isReadOnly}
                  />
                </div>

                {/* Meeting length - editable only for 1-day; greyed out for 2-day event or preset */}
                <div className="flex items-center gap-4">
                  <label className="text-sm text-gray-600 w-48 flex-shrink-0">Meeting length (minutes)</label>
                  <input
                    type="number"
                    min={5}
                    step={5}
                    className={`w-[40%] rounded-md border border-gray-300 px-3 py-2 ${isReadOnly ? readonlyClass : ""}`}
                    value={day.lengthMinutes}
                    onChange={(e) => updateMeetingDay(day.id, { lengthMinutes: Number(e.target.value) })}
                    disabled={isReadOnly}
                    readOnly={isReadOnly}
                  />
                  <div className="text-xs text-gray-500">
                    Used to generate slots. Common: 15, 20, 25, 30.
                  </div>
                </div>
              </div>
            ));
          })()}

          {/* Add Meeting Day button - only for 1-day event */}
          {!isTwoDayEvent && !(twoDayOption && PRESET_LAYOUTS[twoDayOption] && meetingDays.length >= 2) && (
            <button
              type="button"
              onClick={addMeetingDay}
              className="text-sm text-[#0D5EBF] hover:underline self-start"
            >
              + Add a Meeting Day
            </button>
          )}
        </div>
      </div>
      {/* )} */}
    </div>
  );
}
