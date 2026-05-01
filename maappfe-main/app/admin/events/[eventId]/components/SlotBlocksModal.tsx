"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { apiFetch } from "@/lib/apiFetch";
import { CalendarIcon } from "../../../lib/components/Icons";
import { useEventData } from "../EventDataContext";

type Slot = {
  id: string;
  slot_index: number;
  starts_at: string;
  ends_at: string;
  is_active: boolean;
};

type SlotBlock = {
  id: string;
  slot: string | Slot;
  reason?: string | null;

  conference_sponsorship?: string;
  conference_delegate?: string;
};

type Mode = "sponsor" | "delegate";

function slotIdOf(b: SlotBlock) {
  return typeof b.slot === "string" ? b.slot : b.slot.id;
}

function fmtRange(slot: Slot) {
  const start = new Date(slot.starts_at);
  const end = new Date(slot.ends_at);
  const startTime = start.toLocaleTimeString(undefined, {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
  const endTime = end.toLocaleTimeString(undefined, {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
  const ampm =
    start
      .toLocaleTimeString(undefined, {
        hour: "2-digit",
        minute: "2-digit",
        hour12: true,
      })
      .toLowerCase()
      .split(/\s/)[1] || "";
  return `${startTime} - ${endTime} ${ampm}`;
}

// Block icon component
function BlockIcon({ fill = "white" }: { fill?: string }) {
  const iconColor = fill === "white" ? "white" : "#0D5EBF";
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width="16"
      height="16"
      viewBox="0 0 16 16"
      fill="none"
    >
      <path
        d="M8 15C4.13401 15 1 11.866 1 8C1 4.13401 4.13401 1 8 1C11.866 1 15 4.13401 15 8C15 11.866 11.866 15 8 15ZM8 16C12.4183 16 16 12.4183 16 8C16 3.58172 12.4183 0 8 0C3.58172 0 0 3.58172 0 8C0 12.4183 3.58172 16 8 16Z"
        fill={fill === "white" ? "black" : "black"}
      />
      <path
        d="M11.3536 4.64645C11.1583 4.45118 10.8417 4.45118 10.6464 4.64645L4.64645 10.6464C4.45118 10.8417 4.45118 11.1583 4.64645 11.3536C4.84171 11.5488 5.15829 11.5488 5.35355 11.3536L11.3536 5.35355C11.5488 5.15829 11.5488 4.84171 11.3536 4.64645Z"
        fill={fill === "white" ? "black" : "black"}
      />
      <path
        fillRule="evenodd"
        clipRule="evenodd"
        d="M15 8C15 11.866 11.866 15 8 15C6.24696 15 4.64443 14.3556 3.41637 13.2907L13.2907 3.41637C14.3556 4.64443 15 6.24696 15 8ZM2.70926 12.5836L12.5836 2.70926C11.3556 1.64441 9.75304 1 8 1C4.13401 1 1 4.13401 1 8C1 9.75304 1.64441 11.3556 2.70926 12.5836ZM16 8C16 12.4183 12.4183 16 8 16C3.58172 16 0 12.4183 0 8C0 3.58172 3.58172 0 8 0C12.4183 0 16 3.58172 16 8Z"
        fill={iconColor}
      />
    </svg>
  );
}

// Format event date
function formatEventDate(dateString: string | null | undefined): string {
  if (!dateString) return "";
  const date = new Date(dateString);
  return date.toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

function slotDateKey(value: string): string {
  if (!value) return "";
  const tIndex = value.indexOf("T");
  if (tIndex > 0) return value.slice(0, tIndex);
  const spaceIndex = value.indexOf(" ");
  if (spaceIndex > 0) return value.slice(0, spaceIndex);
  const parsed = new Date(value);
  if (!Number.isNaN(parsed.getTime())) {
    return `${parsed.getUTCFullYear()}-${String(parsed.getUTCMonth() + 1).padStart(2, "0")}-${String(
      parsed.getUTCDate(),
    ).padStart(2, "0")}`;
  }
  return "";
}

function formatSlotDateLabel(dateKey: string): string {
  if (!dateKey) return "Unknown date";
  const parsed = new Date(`${dateKey}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime())) return dateKey;
  return parsed.toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

async function jsonOrEmpty(res: Response) {
  return res.json().catch(() => ({}));
}

function isEventSettingsRequiredError(message: string | null): boolean {
  if (!message) return false;
  const m = message.toLowerCase();
  return (
    m.includes("two_day_time_option") ||
    m.includes("set event hours") ||
    m.includes("meeting_day") ||
    m.includes("event settings")
  );
}

function parseUtcTimeParts(value: string): { hour: number; minute: number } {
  if (!value) return { hour: 0, minute: 0 };

  let timePart = value;
  const tIndex = value.indexOf("T");
  if (tIndex >= 0) {
    timePart = value.slice(tIndex + 1);
  } else {
    const spaceIndex = value.indexOf(" ");
    if (spaceIndex >= 0) timePart = value.slice(spaceIndex + 1);
  }

  timePart = timePart.replace("Z", "");
  const plusIndex = timePart.indexOf("+");
  const minusIndex = timePart.indexOf("-");
  const tzIndexCandidates = [plusIndex, minusIndex]
    .filter((i) => i > 0)
    .sort((a, b) => a - b);
  if (tzIndexCandidates.length > 0) {
    timePart = timePart.slice(0, tzIndexCandidates[0]);
  }

  const [hh, mm] = timePart.split(":");
  const hour = Number(hh);
  const minute = Number(mm);
  if (Number.isFinite(hour) && Number.isFinite(minute)) return { hour, minute };

  const d = new Date(value);
  if (!Number.isNaN(d.getTime())) {
    return { hour: d.getUTCHours(), minute: d.getUTCMinutes() };
  }

  return { hour: 0, minute: 0 };
}

function formatTime(value: string): string {
  const { hour, minute } = parseUtcTimeParts(value);
  const period = hour >= 12 ? "PM" : "AM";
  const displayHour = hour > 12 ? hour - 12 : hour === 0 ? 12 : hour;
  return `${displayHour}:${minute.toString().padStart(2, "0")} ${period}`;
}

/**
 * Caches to eliminate duplicate GETs while modal opens/closes.
 * Cache keys:
 * - slots: eventId
 * - blocks: `${mode}:${eventId}`
 */
const slotsCache = new Map<string, Slot[]>();
const blocksCache = new Map<string, SlotBlock[]>();

// In-flight request dedupe
const slotsInFlight = new Map<string, Promise<Slot[]>>();
const blocksInFlight = new Map<string, Promise<SlotBlock[]>>();

async function fetchSlots(eventId: string): Promise<Slot[]> {
  if (slotsCache.has(eventId)) return slotsCache.get(eventId)!;
  if (slotsInFlight.has(eventId)) return slotsInFlight.get(eventId)!;

  const p = (async () => {
    const res = await apiFetch(`/api/events/${eventId}/slots`);
    if (!res.ok) {
      const data = await jsonOrEmpty(res);
      throw new Error(data?.detail || "Failed to load event slots.");
    }
    const data = await res.json();
    const list: Slot[] = Array.isArray(data)
      ? data
      : Array.isArray(data?.slots)
        ? data.slots
        : Array.isArray(data?.results)
          ? data.results
          : [];

    const sorted = list
      .slice()
      .sort((a, b) => (a.slot_index ?? 0) - (b.slot_index ?? 0));
    slotsCache.set(eventId, sorted);
    return sorted;
  })();

  slotsInFlight.set(eventId, p);
  try {
    return await p;
  } finally {
    slotsInFlight.delete(eventId);
  }
}

async function fetchBlocks(eventId: string, mode: Mode): Promise<SlotBlock[]> {
  const key = `${mode}:${eventId}`;
  if (blocksCache.has(key)) return blocksCache.get(key)!;
  if (blocksInFlight.has(key)) return blocksInFlight.get(key)!;

  const url =
    mode === "sponsor"
      ? `/api/sponsor-slot-blocks?conference_id=${eventId}`
      : `/api/delegate-slot-blocks?conference_id=${eventId}`;

  const p = (async () => {
    const res = await apiFetch(url);
    if (!res.ok) {
      const data = await jsonOrEmpty(res);
      throw new Error(data?.detail || "Failed to load slot blocks.");
    }
    const data = await res.json();
    const list: SlotBlock[] = Array.isArray(data)
      ? data
      : (data?.results ?? []);
    blocksCache.set(key, list);
    return list;
  })();

  blocksInFlight.set(key, p);
  try {
    return await p;
  } finally {
    blocksInFlight.delete(key);
  }
}

type EventDelegate = {
  id: string;
  first_name: string;
  last_name: string;
  company: { name: string };
  track: { name: string } | null;
  max_meetings_override: number | null;
};

type EventSponsor = {
  id: string;
  sponsorship_level_name: string;
  max_meetings_override: number | null;
  contracted_meetings?: number | null;
  sponsor_company: { company: { name: string } };
};

export default function SlotBlocksModal({
  open,
  onClose,
  mode,
  eventId,
  entityId,
  title,
  delegate,
  sponsor,
}: {
  open: boolean;
  onClose: () => void;
  mode: Mode;
  eventId: string;
  entityId: string; // conference_sponsorship OR conference_delegate
  title: string;
  delegate?: EventDelegate | null;
  sponsor?: EventSponsor | null;
}) {
  const { event } = useEventData();
  const [slots, setSlots] = useState<Slot[]>([]);
  const [allBlocks, setAllBlocks] = useState<SlotBlock[]>([]);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [maxMeetings, setMaxMeetings] = useState<number>(10);
  const [contractedMeetings, setContractedMeetings] = useState<number>(2);
  const [saving, setSaving] = useState(false);

  // reason draft per slot (for UI input)
  const [reasonDraft, setReasonDraft] = useState<Record<string, string>>({});

  // Track original input values to detect changes
  const [originalMaxMeetings, setOriginalMaxMeetings] = useState<number>(10);

  // prevent duplicate initial loads per open
  const loadedOnceRef = useRef(false);

  // Initialize max meetings and contracted meetings from delegate/sponsor
  useEffect(() => {
    if (open) {
      if (mode === "delegate" && delegate) {
        const value = delegate.max_meetings_override ?? 10;
        setMaxMeetings(value);
        setOriginalMaxMeetings(value);
      } else if (mode === "sponsor" && sponsor) {
        const maxValue = sponsor.max_meetings_override ?? 14;
        setMaxMeetings(maxValue);
        setOriginalMaxMeetings(maxValue);
      }
    }
  }, [open, mode, delegate, sponsor]);

  // Original blocks from API (for this entity)
  const blocksForEntity = useMemo(() => {
    return allBlocks.filter((b) =>
      mode === "sponsor"
        ? b.conference_sponsorship === entityId
        : b.conference_delegate === entityId,
    );
  }, [allBlocks, mode, entityId]);

  // Map of slot ID -> block (from API)
  const blockBySlotId = useMemo(() => {
    const map = new Map<string, SlotBlock>();
    for (const b of blocksForEntity) map.set(slotIdOf(b), b);
    return map;
  }, [blocksForEntity]);

  const groupedSlots = useMemo(() => {
    const sorted = slots.slice().sort((a, b) => {
      const byStart =
        new Date(a.starts_at).getTime() - new Date(b.starts_at).getTime();
      if (byStart !== 0) return byStart;
      return (a.slot_index ?? 0) - (b.slot_index ?? 0);
    });

    const groups = new Map<string, Slot[]>();
    for (const slot of sorted) {
      const key = slotDateKey(slot.starts_at);
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key)!.push(slot);
    }
    return groups;
  }, [slots]);

  // Initial load (slots + blocks) only once per modal open
  useEffect(() => {
    if (!open) {
      loadedOnceRef.current = false;
      return;
    }
    if (loadedOnceRef.current) return;

    loadedOnceRef.current = true;

    (async () => {
      setLoading(true);
      setErr(null);
      try {
        const [slotList, blockList] = await Promise.all([
          fetchSlots(eventId),
          fetchBlocks(eventId, mode),
        ]);

        setSlots(slotList);
        setAllBlocks(blockList);

        // seed drafts from blocks
        const rd: Record<string, string> = {};
        for (const b of blockList) {
          const sid = slotIdOf(b);
          if (b.reason) rd[sid] = b.reason;
        }
        setReasonDraft((prev) => ({ ...rd, ...prev }));
      } catch (e: any) {
        setErr(e?.message || "Error");
      } finally {
        setLoading(false);
      }
    })();
  }, [open, eventId, mode]);

  async function retryFullModalLoad() {
    setLoading(true);
    setErr(null);
    try {
      slotsCache.delete(eventId);
      blocksCache.delete(`${mode}:${eventId}`);
      const [slotList, blockList] = await Promise.all([
        fetchSlots(eventId),
        fetchBlocks(eventId, mode),
      ]);
      setSlots(slotList);
      setAllBlocks(blockList);
      const rd: Record<string, string> = {};
      for (const b of blockList) {
        const sid = slotIdOf(b);
        if (b.reason) rd[sid] = b.reason;
      }
      setReasonDraft((prev) => ({ ...rd, ...prev }));
    } catch (e: unknown) {
      setErr(e instanceof Error ? e.message : "Error");
    } finally {
      setLoading(false);
    }
  }

  async function refreshBlocksOnly() {
    setLoading(true);
    setErr(null);
    try {
      const key = `${mode}:${eventId}`;
      blocksCache.delete(key); // bust cache, refetch fresh once
      const blockList = await fetchBlocks(eventId, mode);
      setAllBlocks(blockList);
    } catch (e: any) {
      setErr(e?.message || "Error");
    } finally {
      setLoading(false);
    }
  }

  // Block a slot immediately via API
  async function blockSlot(slotId: string) {
    setLoading(true);
    setErr(null);

    try {
      const baseUrl =
        mode === "sponsor"
          ? `/api/sponsor-slot-blocks?conference_id=${eventId}`
          : `/api/delegate-slot-blocks?conference_id=${eventId}`;

      const body =
        mode === "sponsor"
          ? {
              conference_sponsorship: entityId,
              slot: slotId,
              reason: reasonDraft[slotId] || "",
            }
          : {
              conference_delegate: entityId,
              slot: slotId,
              reason: reasonDraft[slotId] || "",
            };

      const res = await apiFetch(baseUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });

      if (!res.ok) {
        const data = await jsonOrEmpty(res);
        throw new Error(data?.detail || `Failed to block slot ${slotId}`);
      }

      // Refresh blocks to get the new block
      await refreshBlocksOnly();
    } catch (e: any) {
      setErr(e?.message || "Error blocking slot");
    } finally {
      setLoading(false);
    }
  }

  // Unblock a slot immediately via API
  async function unblockSlot(slotId: string) {
    const block = blockBySlotId.get(slotId);
    if (!block) return;

    setLoading(true);
    setErr(null);

    try {
      const url =
        mode === "sponsor"
          ? `/api/sponsor-slot-blocks/${block.id}?conference_id=${eventId}`
          : `/api/delegate-slot-blocks/${block.id}?conference_id=${eventId}`;

      const res = await apiFetch(url, { method: "DELETE" });

      if (!res.ok) {
        const data = await jsonOrEmpty(res);
        throw new Error(data?.detail || `Failed to unblock slot ${slotId}`);
      }

      // Refresh blocks to remove the deleted block
      await refreshBlocksOnly();
    } catch (e: any) {
      setErr(e?.message || "Error unblocking slot");
    } finally {
      setLoading(false);
    }
  }

  // Save all changes in a single PATCH request
  async function executePendingChanges() {
    if (maxMeetings === null || maxMeetings < 0) {
      alert("Max meetings must be a positive number");
      return;
    }

    setSaving(true);
    try {
      // Use correct API endpoints with entityId (conference_sponsorship_id or conference_delegate_id)
      const url =
        mode === "delegate"
          ? `/api/conference-delegates/${entityId}`
          : `/api/sponsors/${entityId}`;

      // Build payload based on mode
      const payload: Record<string, unknown> = {
        max_meetings_override: maxMeetings,
      };

      const res = await apiFetch(url, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      if (!res.ok) {
        const data = await jsonOrEmpty(res);
        alert(data?.detail || "Failed to update settings");
        setSaving(false);
        return;
      }

      // Update local state and original values
      if (mode === "delegate" && delegate) {
        (delegate as any).max_meetings_override = maxMeetings;
      } else if (mode === "sponsor" && sponsor) {
        (sponsor as any).max_meetings_override = maxMeetings;
      }

      setOriginalMaxMeetings(maxMeetings);

      alert("Settings updated successfully");
      onClose();
    } catch (e: any) {
      alert(e?.message || "Error updating settings");
    } finally {
      setSaving(false);
    }
  }

  const delegateName = delegate
    ? `${delegate.first_name} ${delegate.last_name}`.trim()
    : "";
  const companyName =
    delegate?.company?.name || sponsor?.sponsor_company?.company?.name || "";
  const trackName = delegate?.track?.name || "PAY29";
  const levelName = sponsor?.sponsorship_level_name || "";

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3 sm:p-6">
      <div className="bg-white rounded-lg shadow-xl w-full max-w-[500px] max-h-[90vh] overflow-hidden flex flex-col">
        {/* Header */}
        <div className="px-6 py-4 shrink-0">
          <div className="flex items-center justify-between mb-4">
            <h4 className="text-lg font-semibold text-gray-900">
              {mode === "delegate"
                ? "Manage Slots - Delegate"
                : "Manage Slots - Sponsor"}
            </h4>
            <button
              onClick={onClose}
              className="text-gray-400 hover:text-gray-600 transition-colors flex-shrink-0"
              aria-label="Close"
            >
              <svg width="20" height="20" viewBox="0 0 20 20" fill="none">
                <path
                  d="M15 5L5 15M5 5L15 15"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                />
              </svg>
            </button>
          </div>

          {/* Delegate/Sponsor Information */}
          <div className="flex flex-col gap-4">
            {mode === "delegate" ? (
              <>
                <div className="flex items-center gap-4">
                  <label className="text-sm font-medium text-gray-700 w-48 flex-shrink-0">
                    Name
                  </label>
                  <div className="text-sm font-semibold text-gray-900">
                    {delegateName || "—"}
                  </div>
                </div>
                <div className="flex items-center gap-4">
                  <label className="text-sm font-medium text-gray-700 w-48 flex-shrink-0">
                    Company
                  </label>
                  <div className="text-sm font-semibold text-gray-900">
                    {companyName || "—"}
                  </div>
                </div>
                <div className="flex items-center gap-4">
                  <label className="text-sm font-medium text-gray-700 w-48 flex-shrink-0">
                    Track
                  </label>
                  <div className="text-sm font-semibold text-gray-900">
                    {trackName}
                  </div>
                </div>
                {levelName && (
                  <div className="flex items-center gap-4">
                    <label className="text-sm font-medium text-gray-700 w-48 flex-shrink-0">
                      Level
                    </label>
                    <div className="text-sm font-semibold text-gray-900">
                      {levelName}
                    </div>
                  </div>
                )}
                <div className="flex items-center gap-4">
                  <label className="text-sm font-medium text-gray-700 w-48 flex-shrink-0">
                    Max Meetings
                  </label>
                  <input
                    type="number"
                    min={0}
                    step={1}
                    className="w-[50%] rounded-md border border-gray-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#0D5EBF] focus:border-transparent"
                    value={maxMeetings}
                    onChange={(e) => {
                      const value = e.target.value
                        ? Number(e.target.value)
                        : 10;
                      setMaxMeetings(value);
                    }}
                    onKeyDown={(e) => {
                      // Only allow numbers, backspace, delete, arrow keys
                      if (
                        !/[0-9]/.test(e.key) &&
                        ![
                          "Backspace",
                          "Delete",
                          "ArrowLeft",
                          "ArrowRight",
                          "Tab",
                        ].includes(e.key)
                      ) {
                        e.preventDefault();
                      }
                    }}
                  />
                </div>
              </>
            ) : (
              <>
                <div className="flex items-center gap-4">
                  <label className="text-sm font-medium text-gray-700 w-48 flex-shrink-0">
                    Company Name
                  </label>
                  <div className="text-sm font-semibold text-gray-900">
                    {companyName || "—"}
                  </div>
                </div>
                <div className="flex items-center gap-4">
                  <label className="text-sm font-medium text-gray-700 w-48 flex-shrink-0">
                    Sponsorship Level
                  </label>
                  <div className="text-sm font-semibold text-gray-900">
                    {levelName || "—"}
                  </div>
                </div>
                <div className="flex items-center gap-4">
                  <label className="text-sm font-medium text-gray-700 w-48 flex-shrink-0">
                    Max Meetings
                  </label>
                  <input
                    type="number"
                    min={0}
                    step={1}
                    className="w-[50%] rounded-md border border-gray-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#0D5EBF] focus:border-transparent"
                    value={maxMeetings}
                    onChange={(e) => {
                      const value = e.target.value
                        ? Number(e.target.value)
                        : 14;
                      setMaxMeetings(value);
                    }}
                    onKeyDown={(e) => {
                      // Only allow numbers, backspace, delete, arrow keys
                      if (
                        !/[0-9]/.test(e.key) &&
                        ![
                          "Backspace",
                          "Delete",
                          "ArrowLeft",
                          "ArrowRight",
                          "Tab",
                        ].includes(e.key)
                      ) {
                        e.preventDefault();
                      }
                    }}
                  />
                </div>
                
                <div className="flex items-center gap-4">
                  <label className="text-sm font-medium text-gray-700 w-48 flex-shrink-0">
                    Contracted Meetings
                  </label>
                  <input
                    type="number"
                    min={0}
                    step={1}
                    className="w-[50%] rounded-md border border-gray-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#0D5EBF] focus:border-transparent"
                    value={contractedMeetings}
                    onChange={(e) => {
                      const value = e.target.value
                        ? Number(e.target.value)
                        : 10;
                      setContractedMeetings(value);
                    }}
                    onKeyDown={(e) => {
                      // Only allow numbers, backspace, delete, arrow keys
                      if (
                        !/[0-9]/.test(e.key) &&
                        ![
                          "Backspace",
                          "Delete",
                          "ArrowLeft",
                          "ArrowRight",
                          "Tab",
                        ].includes(e.key)
                      ) {
                        e.preventDefault();
                      }
                    }}
                  />
                </div>
              </>
            )}
          </div>

          {/* Action Buttons */}
          <div className="mt-6 flex justify-center gap-4">
            <button
              className="px-4 py-2 text-sm font-medium text-[#0D5EBF] bg-white border border-[#0D5EBF] rounded-md hover:bg-gray-50 transition-colors"
              onClick={() => {
                // Reset inputs to original values and close
                setMaxMeetings(originalMaxMeetings);
                onClose();
              }}
              type="button"
            >
              Cancel
            </button>
            <button
              className="px-4 py-2 text-sm font-medium text-white bg-[#0D5EBF] rounded-md hover:bg-[#0a4da3] transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
              onClick={executePendingChanges}
              disabled={
                saving || loading || maxMeetings === originalMaxMeetings
              }
              type="button"
            >
              Update
            </button>
          </div>
        </div>

        {/* Body (scrollable) */}
        <div className="flex-1 overflow-y-auto px-6 py-4">
          {loading && <div className="text-sm text-gray-500">Loading…</div>}

          {err && (
            <div
              className={`mb-4 rounded-lg border p-4 ${isEventSettingsRequiredError(err) ? "border-amber-200 bg-amber-50" : "border-red-200 bg-red-50"}`}
            >
              {isEventSettingsRequiredError(err) ? (
                <>
                  <p className="text-sm font-medium text-gray-900 mb-2">
                    To manage slots, set Two-day Agenda Preset hours in Event
                    Settings first
                  </p>
                  <div className="flex flex-wrap items-center gap-3">
                    <Link
                      href={`/admin/settings/${eventId}`}
                      className="inline-flex items-center justify-center rounded-full bg-[#0D5EBF] px-4 py-2 text-sm font-medium text-white hover:bg-[#0a4a9f]"
                    >
                      Go to Event Settings
                    </Link>
                  </div>
                </>
              ) : (
                <div className="text-sm text-red-700">
                  {err}{" "}
                  <button
                    className="underline hover:no-underline"
                    onClick={retryFullModalLoad}
                  >
                    Retry
                  </button>
                </div>
              )}
            </div>
          )}

          {!loading && !err && slots.length === 0 && (
            <div className="text-sm text-gray-500 text-center py-8">
              No slots found for this event.
            </div>
          )}

          {!loading && !err && slots.length > 0 && (
            <>
              {Array.from(groupedSlots.entries()).map(([dateKey, daySlots]) => (
                <div key={dateKey || "unknown-date"} className="mb-6 last:mb-0">
                  <div className="flex items-center gap-2 mb-4">
                    <CalendarIcon />
                    <span className="text-sm text-gray-700">
                      {dateKey
                        ? formatSlotDateLabel(dateKey)
                        : formatEventDate(event?.start_date)}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                    {daySlots.map((s) => {
                      const block = blockBySlotId.get(s.id);
                      const blocked = Boolean(block);

                      return (
                        <div
                          key={s.id}
                          className="rounded-[4px] border border-[#EDEEF1] p-2 bg-white group relative"
                        >
                          {/* Default content - shown when not hovering */}
                          <div className="group-hover:opacity-0 transition-opacity">
                            {/* Card header with slot info and status */}
                            <div className="flex items-start justify-between gap-2 mb-2">
                              <div className="min-w-0 flex-1">
                                <div className="text-sm font-bold text-[#00429D] leading-[160%]">
                                  Slot {s.slot_index}:
                                </div>
                              </div>

                              {/* Status label */}
                              {blocked ? (
                                <span className="rounded-[4px] bg-[#FFE0E0] text-[#9F1A1A] text-[10px] font-normal leading-[130%] px-2 py-1 whitespace-nowrap flex-shrink-0">
                                  Blocked
                                </span>
                              ) : s.is_active ? (
                                <span className="rounded-[4px] bg-[#E3F5EA] text-[#15803D] text-[10px] font-normal leading-[130%] px-2 py-1 whitespace-nowrap flex-shrink-0">
                                  Active
                                </span>
                              ) : null}
                            </div>
                            {/* Time range - full width below */}
                            <div className="text-sm font-normal text-[#4A4E5A] leading-[160%] w-full">
                              {fmtRange(s)}
                            </div>
                          </div>

                          {/* Button - shown on hover */}
                          <div className="absolute inset-0 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity p-1">
                            {blocked ? (
                              <button
                                className="w-full h-full rounded-full border border-[#0D5EBF] bg-white text-[#0D5EBF] text-sm font-normal leading-[160%] hover:bg-gray-50 transition-colors flex items-center justify-center gap-2"
                                onClick={() => unblockSlot(s.id)}
                                type="button"
                                disabled={loading}
                              >
                                Unblock Slot
                                <BlockIcon fill="blue" />
                              </button>
                            ) : (
                              <button
                                className="w-full h-full rounded-full bg-[#0D5EBF] text-white text-sm font-normal leading-[160%] hover:bg-[#0a4da3] transition-colors flex items-center justify-center gap-2"
                                onClick={() => blockSlot(s.id)}
                                type="button"
                                disabled={loading}
                              >
                                Block Slot
                                <BlockIcon fill="white" />
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
