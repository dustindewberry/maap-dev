"use client";

import { useEffect, useState } from "react";
import { apiFetch } from "@/lib/apiFetch";
import type { EventDto } from "../types/events";
import {
  ensureDashboardMetaForEventList,
  mergeEventsWithDashboardMeta,
} from "../utils/eventDashboardMetaCache";

interface UseEventsReturn {
  events: EventDto[];
  loading: boolean;
  error: string | null;
  reload: () => Promise<void>;
}

export function useEvents(): UseEventsReturn {
  const [events, setEvents] = useState<EventDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  async function loadEvents() {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch("/api/events");
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data?.detail || "Failed to load events");
      }
      const data = await res.json();
      const list: EventDto[] = Array.isArray(data) ? data : data?.results ?? [];
      const meta = await ensureDashboardMetaForEventList(list);
      setEvents(mergeEventsWithDashboardMeta(list, meta));
    } catch (e: any) {
      setError(e?.message || "Error loading events");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadEvents();
  }, []);

  return {
    events,
    loading,
    error,
    reload: loadEvents,
  };
}
