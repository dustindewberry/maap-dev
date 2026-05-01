"use client";

import { useMemo } from "react";
import type { EventDto, TabKey, SortKey } from "../types/events";
import { isOngoingEvent, isPastEvent } from "../utils/events";

interface UseEventFiltersProps<T extends EventDto> {
  events: T[];
  tab: TabKey;
  search: string;
  eventType: string;
  trackId: string;
  sortBy: SortKey;
}

// Calculate days left until event start (negative if past)
function calculateDaysLeft(startDate: string | null | undefined): number | null {
  if (!startDate) return null;
  const start = new Date(startDate);
  const now = new Date();
  now.setHours(0, 0, 0, 0);
  start.setHours(0, 0, 0, 0);
  const diffTime = start.getTime() - now.getTime();
  const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
  return diffDays;
}

// Helper to check if event is a dinner
function isDinnerEvent(e: EventDto): boolean {
  return e.event_type?.toLowerCase() === "dinner" || false;
}

export function useEventFilters<T extends EventDto>({
  events,
  tab,
  search,
  eventType,
  trackId,
  sortBy,
}: UseEventFiltersProps<T>) {
  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    let list = [...events];

    // Filter by tab (past/upcoming, with dinner filtering)
    if (tab === "past") {
      list = list.filter((e) => isPastEvent(e) && !isDinnerEvent(e));
    } else if (tab === "upcoming") {
      list = list.filter((e) => !isPastEvent(e) && !isDinnerEvent(e));
    } else if (tab === "dinners") {
      // Sponsor dashboard groups all dinner events together
      list = list.filter((e) => isDinnerEvent(e));
    } else if (tab === "past-dinners") {
      list = list.filter((e) => isPastEvent(e) && isDinnerEvent(e));
    } else if (tab === "upcoming-dinners") {
      list = list.filter((e) => !isPastEvent(e) && isDinnerEvent(e));
    }

    // Filter by event type (status)
    if (eventType) {
      list = list.filter((e) => e.status === eventType);
    }

    // Filter by track
    if (trackId) {
      list = list.filter((e) => {
        if (!e.tracks || e.tracks.length === 0) return false;
        return e.tracks.some((track) => track.id === trackId);
      });
    }

    // Search (by name or code)
    if (q) {
      list = list.filter((e) => {
        const name = (e.name || "").toLowerCase();
        const code = (e.code || "").toLowerCase();
        return name.includes(q) || code.includes(q);
      });
    }

    // Sort
    list.sort((a, b) => {
      if (sortBy === "name") {
        return a.name.toLowerCase().localeCompare(b.name.toLowerCase());
      }

      // date sorting:
      // - upcoming tabs: ongoing first, then nearest upcoming
      // - past tabs: most recently ended first
      const isPastTab = tab === "past" || tab === "past-dinners";
      if (isPastTab) {
        const aEnd = new Date(a.end_date).getTime();
        const bEnd = new Date(b.end_date).getTime();
        return bEnd - aEnd;
      }

      const aIsOngoing = isOngoingEvent(a);
      const bIsOngoing = isOngoingEvent(b);
      if (aIsOngoing && !bIsOngoing) return -1;
      if (!aIsOngoing && bIsOngoing) return 1;

      // For non-ongoing upcoming events, keep nearest starts first.
      const aDaysLeft = calculateDaysLeft(a.start_date);
      const bDaysLeft = calculateDaysLeft(b.start_date);

      // Events with no date go to the very end
      if (aDaysLeft === null && bDaysLeft === null) return 0;
      if (aDaysLeft === null) return 1;
      if (bDaysLeft === null) return -1;

      // Past events (negative days) go to bottom
      const aIsPast = aDaysLeft < 0;
      const bIsPast = bDaysLeft < 0;

      if (aIsPast && !bIsPast) return 1; // a is past, b is future -> a goes after
      if (!aIsPast && bIsPast) return -1; // a is future, b is past -> a goes first

      // Both are future or both are past: sort by days left ascending (urgent first)
      return aDaysLeft - bDaysLeft;
    });

    return list;
  }, [events, tab, search, eventType, trackId, sortBy]);

  return filtered;
}
