export type EventTrack = {
  id: string;
  name: string;
  order: number;
};

export type EventDto = {
  id: string;
  code: string;
  name: string;
  start_date: string; // "YYYY-MM-DD"
  end_date: string; // "YYYY-MM-DD"
  status: string; // e.g. "draft" | "active" | "finished"
  timezone: string; // e.g. "UTC"
  tracks?: EventTrack[]; // Optional, may not be in list view
  event_type?: string; // Optional event type field
};

export type TabKey = "upcoming" | "past" | "upcoming-dinners" | "past-dinners" | "dinners";
export type SortKey = "date" | "name";

export const STATUS_LABELS: Record<string, string> = {
  draft: "Not Started",
  active: "Live",
  finished: "Finished",
};
