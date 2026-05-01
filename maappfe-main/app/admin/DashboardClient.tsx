"use client";

import { useState } from "react";
import { AdminHeader } from "./lib/components/AdminHeader/AdminHeader";
import { Tabs } from "./lib/components/Tabs/Tabs";
import { SearchInput } from "./lib/components/SearchInput/SearchInput";
import { EventCard } from "./lib/components/EventCard/EventCard";
import { useEvents } from "./lib/hooks/useEvents";
import { useEventFilters } from "./lib/hooks/useEventFilters";
import type { TabKey } from "./lib/types/events";

const TABS = [
  { key: "upcoming", label: "Upcoming Events" },
  { key: "past", label: "Past Events" },
  { key: "dinners", label: "Dinners" },
];

export default function DashboardClient() {
  const [tab, setTab] = useState<TabKey>("upcoming");
  const [search, setSearch] = useState<string>("");

  const { events, loading, error, reload } = useEvents();

  const filteredEvents = useEventFilters({ 
    events, 
    tab, 
    search, 
    eventType: "", 
    trackId: "", 
    sortBy: "date" 
  });

  return (
    <div className="min-h-screen bg-white">
      <AdminHeader />

      <div className="mx-auto max-w-7xl px-6 py-8">
        <h1 className="text-3xl font-semibold text-gray-900">Dashboard</h1>

        <div className="mt-8 flex items-center justify-between gap-4">
          <Tabs
            tabs={TABS}
            activeTab={tab}
            onTabChange={(key) => setTab(key as TabKey)}
          />
          
          <div className="w-100">
            <SearchInput
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by event name or code"
            />
          </div>
        </div>

        {/* Content */}
        <div className="mt-6">
          {loading && <div className="text-sm text-gray-500">Loading events…</div>}

          {error && (
            <div className="text-sm text-red-600">
              {error}{" "}
              <button className="underline" onClick={reload}>
                Retry
              </button>
            </div>
          )}

          {!loading && !error && filteredEvents.length === 0 && (
            <div className="text-sm text-gray-500">No events match your search.</div>
          )}

          <div className="mt-4 space-y-3">
            {filteredEvents.map((event) => {
              return <EventCard key={event.id} event={event} />;
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
