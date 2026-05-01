"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { apiFetch } from "@/lib/apiFetch";

const inputClassName =
  "w-full px-3 py-2 border border-gray-300 rounded-md bg-white text-gray-900 focus:outline-none focus:ring-2 focus:ring-[#0D5EBF] focus:border-transparent";
const labelClassName = "block text-sm font-medium text-gray-700 mb-1";

type Slot = {
  id: string;
  slot_index: number;
  starts_at: string;
  ends_at: string;
  is_active: boolean;
  slot_type?: "standard" | "manual_override";
  is_generation_eligible?: boolean;
};

type Meeting = {
  id: string;
  schedule_run: string | null;
  slot: Slot;
  delegate: string;
  delegate_name: string;
  conference_sponsorship: string;
  sponsor_company_name: string;
  status: "draft" | "confirmed" | "cancelled";
};

type Sponsor = {
  id: string; // conference_sponsorship uuid
  sponsor_company: { company: { name: string } };
  status: string;
};

type Delegate = {
  id: string; // delegate uuid
  first_name: string;
  last_name: string;
};

type ExistingMeeting = {
  id: string;
  slot: { id: string };
  delegate: string;
  conference_sponsorship: string;
  status: "draft" | "confirmed" | "cancelled";
};

function fullName(d: Delegate) {
  return `${d.first_name ?? ""} ${d.last_name ?? ""}`.trim();
}

async function jsonOrEmpty(res: Response) {
  return res.json().catch(() => ({}));
}

function formatSlotLabel(slot: Slot) {
  const starts = new Date(slot.starts_at);
  const ends = new Date(slot.ends_at);

  const date = Number.isNaN(starts.getTime())
    ? ""
    : starts.toISOString().slice(0, 10);

  const startTime = Number.isNaN(starts.getTime())
    ? ""
    : starts.toISOString().slice(11, 16);

  const endTime = Number.isNaN(ends.getTime())
    ? ""
    : ends.toISOString().slice(11, 16);

  const typeLabel = slot.slot_type === "manual_override" ? " · Manual override" : "";

  return `${date} ${startTime}–${endTime}${typeLabel}`;
}



export default function MeetingModal({
  open,
  onClose,
  eventId,

  // if editing existing meeting
  meeting,

  // if adding from empty cell
  scheduleRunId,

  // slot to preselect when adding
  initialSlotId,
  // preselect entity depending on grid mode
  initialDelegateId,
  initialSponsorshipId,

  // refresh schedule after changes
  onChanged,
  existingMeetings,
}: {
  open: boolean;
  onClose: () => void;
  eventId: string;

  meeting: Meeting | null;

  scheduleRunId: string | null;

  initialSlotId?: string;
  initialDelegateId?: string;
  initialSponsorshipId?: string;

  onChanged: () => Promise<void>;
  existingMeetings: ExistingMeeting[];
}) {
  const isEdit = Boolean(meeting?.id);
  const modalRef = useRef<HTMLDivElement>(null);

  const [loading, setLoading] = useState(false);

  // options
  const [slots, setSlots] = useState<Slot[]>([]);
  const [delegates, setDelegates] = useState<Delegate[]>([]);
  const [sponsors, setSponsors] = useState<Sponsor[]>([]);

  // form
  const [slotId, setSlotId] = useState<string>("");
  const [delegateId, setDelegateId] = useState<string>("");
  const [sponsorshipId, setSponsorshipId] = useState<string>("");
  const [status, setStatus] = useState<"draft" | "confirmed" | "cancelled">("draft");

  const [slotMode, setSlotMode] = useState<"existing" | "custom">("existing");
  const [customDate, setCustomDate] = useState("");
  const [customStartTime, setCustomStartTime] = useState("");
  const [customEndTime, setCustomEndTime] = useState("");

  // Load options when opening
  useEffect(() => {
    if (!open) return;

    (async () => {
      setLoading(true);
      try {
        // Slots: new endpoint you already created
        const slotsRes = await apiFetch(`/api/events/${eventId}/slots?two_day_time_option=option_1`);
        const slotsData = await slotsRes.json().catch(() => ({}));
        const slotList: Slot[] = Array.isArray(slotsData)
          ? slotsData
          : slotsData?.slots ?? slotsData?.results ?? [];
        setSlots(slotList.slice().sort((a, b) => a.slot_index - b.slot_index));

        // Delegates & Sponsors: easiest is to read from event payload, but modal doesn't have it.
        // So for now we load from event detail endpoint (already exists):
        const eventRes = await apiFetch(`/api/events/${eventId}`);
        const eventData = await eventRes.json().catch(() => ({}));

        // delegates in your event payload are full objects; take id + name
        const ds: Delegate[] = (eventData?.delegates ?? []).map((d: any) => ({
          id: d.id,
          first_name: d.first_name,
          last_name: d.last_name,
        }));
        setDelegates(ds);

        const ss: Sponsor[] = (eventData?.sponsors ?? []).map((s: any) => ({
          id: s.id,
          sponsor_company: s.sponsor_company,
          status: s.status,
        }));
        setSponsors(ss);

        // Initialize form values
        if (meeting) {
          setSlotMode("existing");
          setSlotId(meeting.slot.id);
          setDelegateId(meeting.delegate);
          setSponsorshipId(meeting.conference_sponsorship);
          setStatus(meeting.status);
        } else {
          setSlotMode("existing");
          setSlotId(initialSlotId || (slotList[0]?.id ?? ""));
          setDelegateId(initialDelegateId || (ds[0]?.id ?? ""));
          setSponsorshipId(initialSponsorshipId || (ss[0]?.id ?? ""));
          setStatus("draft");
        }
      } finally {
        setLoading(false);
      }
    })();
  }, [open, eventId, meeting, initialSlotId, initialDelegateId, initialSponsorshipId]);

  const conflictState = useMemo(() => {
    if (!delegateId || !sponsorshipId) {
      return { hasConflict: false, message: "" };
    }

    if (!isEdit && slotMode === "custom") {
      return { hasConflict: false, message: "" };
    }

    if (!slotId) {
      return { hasConflict: false, message: "" };
    }

    if (!slotId || !delegateId || !sponsorshipId) {
      return { hasConflict: false, message: "" };
    }

    const currentMeetingId = meeting?.id ?? null;
    const activeMeetings = existingMeetings.filter((m) => m.status !== "cancelled");

    const hasDelegateConflict = activeMeetings.some(
      (m) => m.id !== currentMeetingId && m.slot.id === slotId && m.delegate === delegateId
    );
    const hasSponsorConflict = activeMeetings.some(
      (m) =>
        m.id !== currentMeetingId &&
        m.slot.id === slotId &&
        m.conference_sponsorship === sponsorshipId
    );

    if (!hasDelegateConflict && !hasSponsorConflict) {
      return { hasConflict: false, message: "" };
    }

    const selectedDelegate = delegates.find((d) => d.id === delegateId);
    const selectedSponsor = sponsors.find((s) => s.id === sponsorshipId);
    const delegateName = selectedDelegate ? fullName(selectedDelegate) : "Selected delegate";
    const sponsorName = selectedSponsor?.sponsor_company?.company?.name || "Selected sponsor";

    const parts: string[] = [];
    if (hasDelegateConflict) parts.push(`${delegateName} already has a meeting in this slot.`);
    if (hasSponsorConflict) parts.push(`${sponsorName} already has a meeting in this slot.`);

    return { hasConflict: true, message: parts.join(" ") };
  }, [slotId, delegateId, sponsorshipId, meeting?.id, existingMeetings, delegates, sponsors]);

  useEffect(() => {
    if (open) {
      document.body.style.overflow = "hidden";
    } else {
      document.body.style.overflow = "";
    }
    return () => {
      document.body.style.overflow = "";
    };
  }, [open]);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (modalRef.current && !modalRef.current.contains(event.target as Node)) {
        onClose();
      }
    };
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    if (open) {
      document.addEventListener("mousedown", handleClickOutside);
      document.addEventListener("keydown", handleEscape);
    }
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleEscape);
    };
  }, [open, onClose]);

  const canSave = useMemo(() => {
    const hasSlot =
      isEdit || slotMode === "existing"
        ? Boolean(slotId)
        : Boolean(customDate && customStartTime && customEndTime);

    return Boolean(hasSlot && delegateId && sponsorshipId) && !loading && !conflictState.hasConflict;
  }, [
    isEdit,
    slotMode,
    slotId,
    customDate,
    customStartTime,
    customEndTime,
    delegateId,
    sponsorshipId,
    loading,
    conflictState.hasConflict,
  ]);

  async function save() {
    if (!canSave) return;
    if (conflictState.hasConflict) {
      alert(conflictState.message || "Conflict detected for selected slot.");
      return;
    }

    setLoading(true);
    try {
      if (isEdit && meeting) {
        // PATCH
        const body: any = {
          slot: slotId,
          delegate: delegateId,
          conference_sponsorship: sponsorshipId,
          status,
        };

        const res = await apiFetch(`/api/meetings/${meeting.id}?conference_id=${eventId}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        });

        if (!res.ok) {
          const data = await jsonOrEmpty(res);
          throw new Error(data?.detail || "Failed to update meeting");
        }
      } else {
        // POST (add)
        let resolvedSlotId = slotId;

        if (!isEdit && slotMode === "custom") {
          const createdSlot = await createManualOverrideSlot();
          resolvedSlotId = createdSlot.id;
        }

        const body: any = {
          schedule_run: scheduleRunId,
          slot: resolvedSlotId,
          delegate: delegateId,
          conference_sponsorship: sponsorshipId,
          status,
        };

        const res = await apiFetch(`/api/meetings?conference_id=${eventId}`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        });

        if (!res.ok) {
          const data = await jsonOrEmpty(res);
          throw new Error(data?.detail || "Failed to create meeting");
        }
      }

      await onChanged();
      onClose();
    } catch (e: any) {
      alert(e?.message || "Save failed");
    } finally {
      setLoading(false);
    }
  }

  async function remove() {
    if (!meeting) return;
    if (!confirm("Delete this meeting?")) return;

    setLoading(true);
    try {
      const res = await apiFetch(`/api/meetings/${meeting.id}?conference_id=${eventId}`, {
        method: "DELETE",
      });

      if (!res.ok) {
        const data = await jsonOrEmpty(res);
        throw new Error(data?.detail || "Failed to delete meeting");
      }

      await onChanged();
      onClose();
    } catch (e: any) {
      alert(e?.message || "Delete failed");
    } finally {
      setLoading(false);
    }
  }

  function buildUtcDateTime(date: string, time: string) {
    return `${date}T${time}:00Z`;
  }

  async function createManualOverrideSlot() {
    const startsAt = buildUtcDateTime(customDate, customStartTime);
    const endsAt = buildUtcDateTime(customDate, customEndTime);

    const res = await apiFetch(`/api/events/${eventId}/slots`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        starts_at: startsAt,
        ends_at: endsAt,
      }),
    });

    if (!res.ok) {
      const data = await jsonOrEmpty(res);
      throw new Error(data?.detail || data?.non_field_errors?.[0] || "Failed to create manual slot");
    }

    return res.json() as Promise<Slot>;
  }

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/50 p-4">
      <div
        ref={modalRef}
        className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-lg bg-white shadow-xl"
      >
        <div className="flex items-center justify-between border-b border-gray-200 px-6 py-4">
          <h2 className="text-xl font-semibold text-gray-900">{isEdit ? "Edit Meeting" : "Add Meeting"}</h2>
          <button
            type="button"
            onClick={onClose}
            className="text-gray-400 transition-colors hover:text-gray-600"
            aria-label="Close"
          >
            <svg width="20" height="20" viewBox="0 0 20 20" fill="none" aria-hidden>
              <path
                d="M15 5L5 15M5 5L15 15"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
              />
            </svg>
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-4">
          <div className="space-y-4">
            {conflictState.hasConflict ? (
              <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
                {conflictState.message}
              </div>
            ) : null}
            {loading ? <div className="text-sm text-gray-500">Loading…</div> : null}

            <div>
              <label className={labelClassName}>Time slot</label>

              {!isEdit ? (
                <div className="mb-3 flex gap-3 text-sm">
                  <label className="flex items-center gap-2">
                    <input
                      type="radio"
                      name="slot-mode"
                      value="existing"
                      checked={slotMode === "existing"}
                      onChange={() => setSlotMode("existing")}
                    />
                    Existing slot
                  </label>

                  <label className="flex items-center gap-2">
                    <input
                      type="radio"
                      name="slot-mode"
                      value="custom"
                      checked={slotMode === "custom"}
                      onChange={() => setSlotMode("custom")}
                    />
                    Custom time
                  </label>
                </div>
              ) : null}

              {slotMode === "existing" || isEdit ? (
                <select
                  id="meeting-modal-slot"
                  className={inputClassName}
                  value={slotId}
                  onChange={(e) => setSlotId(e.target.value)}
                >
                  {slots.map((s) => (
                    <option key={s.id} value={s.id}>
                      {formatSlotLabel(s)}
                    </option>
                  ))}
                </select>
              ) : (
                <div className="space-y-3">
                  <div className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
                    This custom time will create an admin-only manual override slot. It will not be used by automatic schedule generation.
                  </div>

                  <div>
                    <label className={labelClassName} htmlFor="manual-slot-date">
                      Date
                    </label>
                    <input
                      id="manual-slot-date"
                      type="date"
                      className={inputClassName}
                      value={customDate}
                      onChange={(e) => setCustomDate(e.target.value)}
                    />
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label className={labelClassName} htmlFor="manual-slot-start">
                        Start time
                      </label>
                      <input
                        id="manual-slot-start"
                        type="time"
                        className={inputClassName}
                        value={customStartTime}
                        onChange={(e) => setCustomStartTime(e.target.value)}
                      />
                    </div>

                    <div>
                      <label className={labelClassName} htmlFor="manual-slot-end">
                        End time
                      </label>
                      <input
                        id="manual-slot-end"
                        type="time"
                        className={inputClassName}
                        value={customEndTime}
                        onChange={(e) => setCustomEndTime(e.target.value)}
                      />
                    </div>
                  </div>
                </div>
              )}
            </div>

            <div>
              <label className={labelClassName} htmlFor="meeting-modal-delegate">
                Delegate
              </label>
              <select
                id="meeting-modal-delegate"
                className={inputClassName}
                value={delegateId}
                onChange={(e) => setDelegateId(e.target.value)}
              >
                {delegates.map((d) => (
                  <option key={d.id} value={d.id}>
                    {fullName(d)}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className={labelClassName} htmlFor="meeting-modal-sponsor">
                Sponsor
              </label>
              <select
                id="meeting-modal-sponsor"
                className={inputClassName}
                value={sponsorshipId}
                onChange={(e) => setSponsorshipId(e.target.value)}
              >
                {sponsors.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.sponsor_company?.company?.name ?? "Sponsor"} {s.status !== "active" ? "(inactive)" : ""}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className={labelClassName} htmlFor="meeting-modal-status">
                Status
              </label>
              <select
                id="meeting-modal-status"
                className={inputClassName}
                value={status}
                onChange={(e) => setStatus(e.target.value as "draft" | "confirmed" | "cancelled")}
              >
                <option value="draft">draft</option>
                <option value="confirmed">confirmed</option>
                <option value="cancelled">cancelled</option>
              </select>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-center gap-3 border-t border-gray-200 px-6 py-4">
          {isEdit ? (
            <button
              type="button"
              className="rounded-md border border-red-300 bg-white px-4 py-2 text-sm font-medium text-red-700 transition-colors hover:bg-red-50 disabled:opacity-50"
              onClick={remove}
              disabled={loading}
            >
              Delete
            </button>
          ) : null}
          <button
            type="button"
            className="rounded-md border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-gray-700 transition-colors hover:bg-gray-50"
            onClick={onClose}
          >
            Cancel
          </button>
          <button
            type="button"
            className="rounded-md bg-[#0D5EBF] px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-[#0a4da3] disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:bg-[#0D5EBF]"
            onClick={save}
            disabled={!canSave}
          >
            {isEdit ? "Save" : "Add"}
          </button>
        </div>
      </div>
    </div>
  );
}

