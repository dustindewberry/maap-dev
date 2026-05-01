import type { EventDto } from "../types/events";

export function isPastEvent(e: EventDto): boolean {
  // Treat dates as whole-day ranges; an event is past only after its end day.
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const end = new Date(e.end_date);
  end.setHours(0, 0, 0, 0);
  return end.getTime() < today.getTime();
}

export function isOngoingEvent(e: EventDto): boolean {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const start = new Date(e.start_date);
  const end = new Date(e.end_date);
  start.setHours(0, 0, 0, 0);
  end.setHours(0, 0, 0, 0);
  const now = today.getTime();
  return start.getTime() <= now && now <= end.getTime();
}

export function formatDateRange(start: string, end: string): string {

  const opts: Intl.DateTimeFormatOptions = {
    month: "long",
    day: "numeric",
    year: "numeric",
  };

  const s = new Date(start);
  const e = new Date(end);

  return `${s.toLocaleDateString(undefined, opts)} – ${e.toLocaleDateString(
    undefined,
    opts
  )}`;
}
