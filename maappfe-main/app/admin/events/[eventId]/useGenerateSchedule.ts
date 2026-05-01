"use client";

import { useCallback, useEffect, useState } from "react";
import { apiFetch } from "@/lib/apiFetch";
import type { EventSponsor } from "./EventDataContext";
import { patchDashboardMetaEvent } from "../../lib/utils/eventDashboardMetaCache";

type RankingSubmissionSummary = {
  status: string;
  submitted_at?: string | null;
};

const rankingCache = new Map<string, RankingSubmissionSummary | null>();

export function useGenerateSchedule({
  eventId,
  sponsors,
  eventStatus,
  onGenerateSuccess,
}: {
  eventId: string;
  sponsors: EventSponsor[] | undefined;
  eventStatus: string | undefined;
  onGenerateSuccess: () => Promise<void>;
}) {
  const [generating, setGenerating] = useState(false);
  const [rankingCheckLoading, setRankingCheckLoading] = useState(false);
  const [allActiveSponsorsSubmitted, setAllActiveSponsorsSubmitted] = useState(false);

  const revalidateRankings = useCallback(
    async (sponsorList: EventSponsor[] | undefined) => {
      const list = sponsorList ?? [];
      const activeSponsors = list.filter((s) => s.status === "active");
      if (activeSponsors.length === 0) {
        setAllActiveSponsorsSubmitted(true);
        return;
      }

      setRankingCheckLoading(true);
      try {
        const missing: string[] = [];
        await Promise.all(
          activeSponsors.map(async (s) => {
            const key = `${eventId}:${s.id}`;
            if (rankingCache.has(key)) {
              const cached = rankingCache.get(key);
              if (!cached || cached.status !== "submitted") missing.push(s.id);
              return;
            }
            const res = await apiFetch(`/api/events/${eventId}/rankings/${s.id}/`);
            if (!res.ok) {
              rankingCache.set(key, null);
              missing.push(s.id);
              return;
            }
            const data = await res.json().catch(() => ({}));
            const summary: RankingSubmissionSummary = {
              status: data?.status ?? "",
              submitted_at: data?.submitted_at ?? null,
            };
            rankingCache.set(key, summary);
            if (summary.status !== "submitted") missing.push(s.id);
          })
        );
        setAllActiveSponsorsSubmitted(missing.length === 0);
      } finally {
        setRankingCheckLoading(false);
      }
    },
    [eventId]
  );

  useEffect(() => {
    revalidateRankings(sponsors);
  }, [eventId, sponsors, revalidateRankings]);

  const canGenerate =
    eventStatus === "active" && allActiveSponsorsSubmitted && !rankingCheckLoading;

  const onGenerateSchedule = useCallback(async () => {
    setGenerating(true);
    try {
      const res = await apiFetch(`/api/events/${eventId}/generate-schedule`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(
          typeof data?.detail === "string" ? data.detail : "Failed to generate schedule"
        );
      }
      patchDashboardMetaEvent(eventId, { scheduleGenerated: true });
      await onGenerateSuccess();
      alert("Schedule generated successfully.");
    } catch (e: unknown) {
      alert(e instanceof Error ? e.message : "Error generating schedule");
    } finally {
      setGenerating(false);
    }
  }, [eventId, onGenerateSuccess]);

  return { generating, canGenerate, onGenerateSchedule };
}
