"use client";

import { useEffect, useMemo, useState } from "react";
import { apiFetch } from "@/lib/apiFetch";

type RankingStatus = "submitted" | "draft" | "missing";

type Sponsor = {
  id: string;
  status: string; // active/inactive
};

type StatusMap = Record<string, RankingStatus>;

const rankingCache = new Map<string, RankingStatus>();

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
      setStatusMap({});
      return;
    }

    let cancelled = false;

    async function load() {
      setLoading(true);

      const newMap: StatusMap = {};

      await Promise.all(
        activeSponsors.map(async (s) => {
          const cacheKey = `${eventId}:${s.id}`;

          if (rankingCache.has(cacheKey)) {
            newMap[s.id] = rankingCache.get(cacheKey)!;
            return;
          }

          try {
            const res = await apiFetch(
              `/api/events/${eventId}/rankings/${s.id}/`
            );

            if (!res.ok) {
              // 404 or no submission
              rankingCache.set(cacheKey, "missing");
              newMap[s.id] = "missing";
              return;
            }

            const data = await res.json();
            const status = data?.status;

            const normalized: RankingStatus =
              status === "submitted"
                ? "submitted"
                : status
                ? "draft"
                : "missing";

            rankingCache.set(cacheKey, normalized);
            newMap[s.id] = normalized;
          } catch {
            rankingCache.set(cacheKey, "missing");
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

    return () => {
      cancelled = true;
    };
  }, [eventId, activeSponsors]);

  return { statusMap, loading };
}
