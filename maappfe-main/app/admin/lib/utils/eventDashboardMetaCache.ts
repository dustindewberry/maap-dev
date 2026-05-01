import { apiFetch } from "@/lib/apiFetch";
import type { EventDto } from "../types/events";

const STORAGE_KEY = "admin-dashboard-event-meta-v1";

export type EventDashboardMeta = {
  rankingSubmitted: boolean;
  scheduleGenerated: boolean;
};

type StoredShape = {
  v: 1;
  events: Record<string, EventDashboardMeta>;
};

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

export function readDashboardMetaMap(): Record<string, EventDashboardMeta> {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (!isRecord(parsed)) return {};
    const events = parsed.events;
    if (!isRecord(events)) return {};
    const out: Record<string, EventDashboardMeta> = {};
    for (const [id, entry] of Object.entries(events)) {
      if (!isRecord(entry)) continue;
      const rankingSubmitted = entry.rankingSubmitted;
      const scheduleGenerated = entry.scheduleGenerated;
      if (typeof rankingSubmitted !== "boolean" || typeof scheduleGenerated !== "boolean") continue;
      out[id] = { rankingSubmitted, scheduleGenerated };
    }
    return out;
  } catch {
    return {};
  }
}

export function writeDashboardMetaMap(map: Record<string, EventDashboardMeta>) {
  if (typeof window === "undefined") return;
  const payload: StoredShape = { v: 1, events: map };
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
}

export function patchDashboardMetaEvent(eventId: string, patch: Partial<EventDashboardMeta>) {
  const map = readDashboardMetaMap();
  const prev: EventDashboardMeta = map[eventId] ?? {
    rankingSubmitted: false,
    scheduleGenerated: false,
  };
  map[eventId] = { ...prev, ...patch };
  writeDashboardMetaMap(map);
}

export function mergeEventsWithDashboardMeta(
  events: EventDto[],
  map: Record<string, EventDashboardMeta>
): EventDto[] {
  return events.map((e) => {
    const m = map[e.id];
    if (!m) return e;
    return {
      ...e,
      schedule_generated: m.scheduleGenerated,
      ranking_open: !m.rankingSubmitted,
    } as EventDto;
  });
}

async function fetchScheduleGenerated(eventId: string): Promise<boolean> {
  try {
    const scheduleRes = await apiFetch(`/api/events/${eventId}/schedule`);
    if (!scheduleRes.ok) return false;
    const data = await scheduleRes.json().catch(() => ({}));
    return Array.isArray((data as { meetings?: unknown }).meetings) &&
      (data as { meetings: unknown[] }).meetings.length > 0;
  } catch {
    return false;
  }
}

async function fetchRankingSubmittedForEvent(eventId: string): Promise<boolean> {
  try {
    const res = await apiFetch(`/api/events/${eventId}`);
    if (!res.ok) return false;
    const ev = await res.json().catch(() => ({}));
    const sponsors = Array.isArray((ev as { sponsors?: unknown }).sponsors)
      ? ((ev as { sponsors: { id: string; status?: string }[] }).sponsors)
      : [];
    const activeSponsors = sponsors.filter((s) => s.status === "active");
    if (activeSponsors.length === 0) return true;

    const results = await Promise.all(
      activeSponsors.map(async (s) => {
        const r = await apiFetch(`/api/events/${eventId}/rankings/${s.id}/`);
        if (!r.ok) return false;
        const data = await r.json().catch(() => ({}));
        return (data as { status?: string }).status === "submitted";
      })
    );
    return results.every(Boolean);
  } catch {
    return false;
  }
}

export async function fetchEventDashboardMeta(eventId: string): Promise<EventDashboardMeta> {
  const [scheduleGenerated, rankingSubmitted] = await Promise.all([
    fetchScheduleGenerated(eventId),
    fetchRankingSubmittedForEvent(eventId),
  ]);
  return { scheduleGenerated, rankingSubmitted };
}

export async function refreshDashboardMetaForEvent(eventId: string): Promise<void> {
  const meta = await fetchEventDashboardMeta(eventId);
  patchDashboardMetaEvent(eventId, meta);
}

/** Reads cache, fetches meta only for events not yet cached, prunes stale ids, persists. */
export async function ensureDashboardMetaForEventList(events: EventDto[]): Promise<Record<string, EventDashboardMeta>> {
  const existing = readDashboardMetaMap();
  const base: Record<string, EventDashboardMeta> = {};

  for (const e of events) {
    const prev = existing[e.id];
    if (prev) base[e.id] = prev;
  }

  const missing = events.filter((e) => !base[e.id]);

  if (missing.length > 0) {
    await Promise.all(
      missing.map(async (e) => {
        base[e.id] = await fetchEventDashboardMeta(e.id);
      })
    );
  }

  writeDashboardMetaMap(base);
  return base;
}
