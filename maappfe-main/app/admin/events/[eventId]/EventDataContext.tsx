"use client";

import { createContext, useContext } from "react";

export type EventCompany = {
  id: string;
  name: string;
  company_type: string;
};

export type EventTrack = {
  id: string;
  name: string;
  order: number;
};

export type NawInformation = {
  id: string;
  conference: string;
  source: string;
  payload: Record<string, any>;
};

export type EventDelegate = {
  id: string;
  first_name: string;
  last_name: string;
  email: string;
  title: string;
  phone: string;
  is_active: boolean;

  headshot_url?: string | null; //

  company: EventCompany;

  conference_delegate_id: string;
  conference_status: string; // "confirmed" | "cancelled" | etc.
  max_meetings_override: number | null;

  track: EventTrack | null;
  naw_information?: NawInformation[];
};

export type SponsorshipLevel = {
  id: string;
  code: string;
  name: string;
  priority: number; // e.g. Bronze=1, Silver=2, Gold=3...
};

export type SponsorCompany = {
  id: string;
  company: EventCompany;
};

export type EventSponsor = {
  id: string; // sponsorship id (used later for ranking route)
  status: string; // "active" etc.
  max_meetings_override: number | null;

  sponsorship_level_name: string; // e.g. "Gold", "Half", "Emerald"
  sponsorship_level: SponsorshipLevel | null; // sometimes null

  sponsor_company: SponsorCompany;
};



export type EventDto = {
  id: string;
  name: string;
  code: string;
  event_type?: string;
  start_date: string;
  end_date: string;
  status: string;
  timezone: string;
  location: string;

  tracks: EventTrack[];
  delegates: EventDelegate[];

  // sponsors also exist, but not needed for delegates list right now
  sponsors: EventSponsor[];

  priority_question_map?: Record<string, string>;
};

type EventDataContextValue = {
  eventId: string;
  event: EventDto | null;
  loading: boolean;
  error: string | null;
  reloadEvent: () => Promise<void>;
};

const EventDataContext = createContext<EventDataContextValue | null>(null);

export function EventDataProvider({
  value,
  children,
}: {
  value: EventDataContextValue;
  children: React.ReactNode;
}) {
  return <EventDataContext.Provider value={value}>{children}</EventDataContext.Provider>;
}

export function useEventData() {
  const ctx = useContext(EventDataContext);
  if (!ctx) throw new Error("useEventData must be used within EventDataProvider");
  return ctx;
}
