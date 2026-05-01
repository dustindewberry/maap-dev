"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { apiFetch } from "@/lib/apiFetch";
import type { FilterOption } from "../../../../admin/lib/components/FilterSelect/FilterSelect";
import { searchInFields } from "../../../../admin/lib/utils/list";
import { useSponsorEventData } from "../EventDataContext";
import { DelegateCard } from "./components/DelegateCard";
import { DelegatesFilters } from "./components/DelegatesFilters";
import type { SponsorListDelegate } from "./types";
import { fullName, mapApiDelegate } from "./utils";

function DelegatesListInner() {
  const { event, eventId, loading: eventLoading } = useSponsorEventData();
  const [search, setSearch] = useState("");
  const [track, setTrack] = useState("");

  const [delegates, setDelegates] = useState<SponsorListDelegate[]>([]);
  const [delegatesLoading, setDelegatesLoading] = useState(true);
  const [delegatesError, setDelegatesError] = useState<string | null>(null);

  const loadDelegates = useCallback(async () => {
    setDelegatesLoading(true);
    setDelegatesError(null);
    try {
      const res = await apiFetch(`/api/sponsor/events/${eventId}/delegates`);
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(
          typeof data === "object" && data && "detail" in data
            ? String((data as { detail?: string }).detail)
            : "Failed to load delegates"
        );
      }
      const data = await res.json().catch(() => []);
      const list: unknown[] = Array.isArray(data) ? data : (data as { results?: unknown[] })?.results ?? [];
      const mapped = list
        .filter((row): row is Record<string, unknown> => Boolean(row && typeof row === "object"))
        .map(mapApiDelegate)
        .filter((d): d is SponsorListDelegate => Boolean(d));
      setDelegates(mapped);
    } catch (e: unknown) {
      setDelegates([]);
      setDelegatesError(e instanceof Error ? e.message : "Error loading delegates");
    } finally {
      setDelegatesLoading(false);
    }
  }, [eventId]);

  useEffect(() => {
    loadDelegates();
  }, [loadDelegates]);

  const trackOptions = useMemo<FilterOption[]>(() => {
    const tracks = new Map<string, string>();
    delegates.forEach((d) => {
      if (d.track?.id) tracks.set(d.track.id, d.track.name);
    });
    return Array.from(tracks.entries())
      .sort((a, b) => a[1].localeCompare(b[1]))
      .map(([value, label]) => ({ value, label }));
  }, [delegates]);

  const filtered = useMemo(() => {
    return delegates.filter((d) => {
      if (
        !searchInFields(search, [
          fullName(d),
          d.email,
          d.title,
          d.company?.name,
          d.track?.name,
          d.conference_status,
        ])
      ) {
        return false;
      }
      if (track && (!d.track || d.track.id !== track)) return false;
      return true;
    });
  }, [delegates, search, track]);

  if (eventLoading) return <div className="text-sm text-gray-500">Loading delegates…</div>;
  if (!event) return <div className="text-sm text-gray-500">Event not found.</div>;

  return (
    <div className="bg-white">
      <div className="flex items-center justify-between gap-2 mb-2">
        <div className="h4-general text-lg font-semibold text-gray-900">
          Delegates
        </div>
      </div>

      <DelegatesFilters
        search={search}
        onSearchChange={setSearch}
        track={track}
        onTrackChange={setTrack}
        trackOptions={trackOptions}
      />

      {delegatesError && (
        <div className="mt-3 text-sm text-red-600">
          {delegatesError}{" "}
          <button type="button" className="underline" onClick={() => loadDelegates()}>
            Retry
          </button>
        </div>
      )}

      {delegatesLoading && <div className="mt-3 text-sm text-gray-500">Loading delegates…</div>}

      <div className="mt-5 space-y-3">
        {!delegatesLoading &&
          filtered.map((d) => {
            const profileHref = `/sponsor/events/${eventId}/delegates/${d.conference_delegate_id}`;
            return <DelegateCard key={d.conference_delegate_id || d.id} delegate={d} profileHref={profileHref} />;
          })}

        {!delegatesLoading && filtered.length === 0 && (
          <div className="card-container p-6 text-sm text-gray-500 text-center">
            No delegates match your filters.
          </div>
        )}
      </div>
    </div>
  );
}

export default function SponsorDelegatesPage() {
  return <DelegatesListInner />;
}
