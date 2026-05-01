"use client";

/**
 * Ranking status is NOT on the event/sponsor objects from GET /api/events/:id.
 * We load it per active sponsor from GET /api/events/:id/rankings/:sponsorshipId/.
 * (No persistent cache — refetch on mount and when the tab becomes visible again.)
 */
import { useEffect, useMemo, useState } from "react";
import { apiFetch } from "@/lib/apiFetch";

type RankingStatus = "submitted" | "draft" | "missing";

type Sponsor = {
  id: string;
  status: string; // active/inactive
};

type StatusMap = Record<string, RankingStatus>;

function normalizeRankingApiStatus(raw: unknown): RankingStatus {
  const s = String(raw ?? "")
    .toLowerCase()
    .trim();
  if (s === "submitted" || s === "complete" || s === "confirmed") return "submitted";
  if (s === "draft" || s === "in_progress" || s === "in progress") return "draft";
  return "missing";
}

export function clearRankingStatusCacheForEvent(eventId: string) {
  void eventId;
}

export function useRankingStatusMap(
  eventId: string,
  sponsors: Sponsor[] | undefined
) {
  const [statusMap, setStatusMap] = useState<StatusMap>({});
  const [loading, setLoading] = useState(false);

  const activeSponsors = useMemo(
    () => (sponsors ?? []).filter((s) => s.status === "active"),
    [sponsors]
  );

  useEffect(() => {
    if (!eventId || activeSponsors.length === 0) {
      return;
    }

    let cancelled = false;

    async function load() {
      setLoading(true);

      const newMap: StatusMap = {};

      await Promise.all(
        activeSponsors.map(async (s) => {
          try {
            const res = await apiFetch(
              `/api/events/${eventId}/rankings/${s.id}/`
            );

            if (!res.ok) {
              newMap[s.id] = "missing";
              return;
            }

            const data = await res.json();
            const normalized = normalizeRankingApiStatus(data?.status);
            if (normalized === "submitted") {
              newMap[s.id] = "submitted";
            } else if (normalized === "draft") {
              newMap[s.id] = "draft";
            } else if (data?.status != null && String(data.status).trim() !== "") {
              newMap[s.id] = "draft";
            } else {
              newMap[s.id] = "missing";
            }
          } catch {
            newMap[s.id] = "missing";
          }
        })
      );

      if (!cancelled) {
        setStatusMap(newMap);
        setLoading(false);
      }
    }

    load();

    const onVisible = () => {
      if (document.visibilityState !== "visible" || cancelled) return;
      void load();
    };
    document.addEventListener("visibilitychange", onVisible);

    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [eventId, activeSponsors]);

  const effectiveStatusMap =
    !eventId || activeSponsors.length === 0 ? {} : statusMap;
  const effectiveLoading =
    !eventId || activeSponsors.length === 0 ? false : loading;

  return { statusMap: effectiveStatusMap, loading: effectiveLoading };
}
