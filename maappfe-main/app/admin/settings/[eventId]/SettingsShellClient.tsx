"use client";

import { useEffect, useState } from "react";
import { apiFetch } from "@/lib/apiFetch";
import { EventDataProvider, EventDto } from "../../events/[eventId]/EventDataContext";
import { AdminHeader } from "../../lib/components/AdminHeader/AdminHeader";

export default function SettingsShellClient({
  eventId,
  children,
}: {
  eventId: string;
  children: React.ReactNode;
}) {
  const [event, setEvent] = useState<EventDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);

  async function loadEvent() {
    setLoading(true);
    setErr(null);
    try {
      const res = await apiFetch(`/api/events/${eventId}`);
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data?.detail || "Failed to load event");
      }
      const ev = await res.json();
      setEvent(ev);
    } catch (e: any) {
      setErr(e?.message || "Error loading event");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadEvent();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [eventId]);

  return (
    <EventDataProvider
      value={{
        eventId,
        event,
        loading,
        error: err,
        reloadEvent: loadEvent,
      }}
    >
      <div className="min-h-screen bg-white">
        <AdminHeader />

        <div className="mx-auto max-w-7xl px-4 sm:px-6 py-6 sm:py-8">
          {/* Error display */}
          {!loading && err && (
            <div className="mb-4 text-sm text-red-600">
              {err}{" "}
              <button className="underline" onClick={loadEvent}>
                Retry
              </button>
            </div>
          )}

          {/* Content */}
          {children}
        </div>
      </div>
    </EventDataProvider>
  );
}
