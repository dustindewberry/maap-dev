"use client";

import { createContext, useContext } from "react";

export type SponsorTrack = {
  id: string;
  salesforce_id: string;
  sponsorship_level_name: string;
  status: string;
  display_name: string;
  resolved_display_name: string;
  track_display_name: string;
  track_resolved_display_name: string;
  track_id: string;
  track_name: string;
  track_order: number;
};

export type SponsorSponsorship = {
  id: string;
  salesforce_id: string;
  status: string;
  max_meetings_override: number | null;
  sponsorship_level_name: string;
  sponsorship_level: {
    id: string;
    code: string;
    name: string;
    priority: number;
  } | null;
  sponsor_company: {
    id: string;
    company_id: string;
    company_name: string;
  } | null;
  tracks: SponsorTrack[];
  ranking_submission_id: string | null;
};

export type SponsorScheduling = {
  meeting_day_start: string | null;
  meeting_day_end: string | null;
  meeting_length_minutes: number | null;
  timezone: string | null;
  two_day_time_option: string | null;
  default_max_meetings_per_sponsor: number | null;
  default_max_meetings_per_delegate: number | null;
  ranking_deadline_at: string | null;
} | null;

export type SponsorFaq = {
  id: string;
  question: string;
  answer: string;
  order: number;
};

export type SponsorMarketingMaterial = {
  id: string;
  title: string;
  material_type: string;
  url: string;
  order: number;
};

export type SponsorEventDetailsDto = {
  id: string;
  salesforce_id: string;
  name: string;
  code: string;
  event_type?: string;
  description?: string;
  start_date: string;
  end_date: string;
  timezone: string;
  location: string;
  status: string;
  sponsorship: SponsorSponsorship | null;
  ranking_status: string;
  can_submit_ranking: boolean;
  ranking_deadline_at: string | null;
  scheduling: SponsorScheduling;
  delegates: SponsorEventDelegate[];
  faqs: SponsorFaq[];
  marketing_materials: SponsorMarketingMaterial[];
  priority_question_map?: Record<string, string>;
};

export type SponsorEventDelegate = {
  id: string;
  conference_delegate_id: string;
  first_name: string;
  last_name: string;
  email: string;
  title: string;
  phone: string;
  conference_status: string;
  headshot_url?: string | null;
  company: {
    id: string;
    name: string;
    company_type: string;
  } | null;
  track: {
    id: string;
    name: string;
    order: number;
  } | null;
};

type EventDataContextValue = {
  eventId: string;
  event: SponsorEventDetailsDto | null;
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

export function useSponsorEventData() {
  const context = useContext(EventDataContext);
  if (!context) {
    throw new Error("useSponsorEventData must be used within EventDataProvider");
  }
  return context;
}

