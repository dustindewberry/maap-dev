import type { TimeSlot } from "../types";

/** "February 8, 2026" from YYYY-MM-DD (UTC calendar date from API slots). */
export function formatScheduleNavDay(isoDate: string): string {
  const m = isoDate.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return isoDate;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  const date = new Date(Date.UTC(y, mo - 1, d));
  return date.toLocaleDateString("en-US", {
    month: "long",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
}

/** Start time only for grid column headers, e.g. "10:30 AM". */
export function formatSlotHeaderTime(slot: TimeSlot): string {
  const period = slot.hour >= 12 ? "PM" : "AM";
  const displayHour =
    slot.hour > 12 ? slot.hour - 12 : slot.hour === 0 ? 12 : slot.hour;
  return `${displayHour}:${slot.minute.toString().padStart(2, "0")} ${period}`;
}

export function formatMeetingDate(startDate: string): string {
  const date = new Date(startDate);
  return date.toLocaleDateString("en-US", {
    month: "long",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
}

export function formatMeetingTimeRange(
  slot: TimeSlot | undefined,
  meetingDuration: number = 30,
): string {
  if (!slot) return "";

  const endMinute = slot.minute + meetingDuration;
  const endHour = slot.hour + Math.floor(endMinute / 60);
  const finalMinute = endMinute % 60;

  const period = slot.hour >= 12 ? "PM" : "AM";
  const displayHour =
    slot.hour > 12 ? slot.hour - 12 : slot.hour === 0 ? 12 : slot.hour;
  const startTime = `${displayHour}:${slot.minute.toString().padStart(2, "0")} ${period}`;

  const endPeriod = endHour >= 12 ? "PM" : "AM";
  const endDisplayHour =
    endHour > 12 ? endHour - 12 : endHour === 0 ? 12 : endHour;
  const endTime = `${endDisplayHour}:${finalMinute.toString().padStart(2, "0")} ${endPeriod}`;

  return `${startTime} - ${endTime}`;
}

export function formatGeneratedDate(date: Date | null): string {
  if (!date) return "Not generated";
  const dateStr = date.toLocaleDateString("en-US", {
    month: "long",
    day: "numeric",
    year: "numeric",
  });
  const hours = date.getHours().toString().padStart(2, "0");
  const minutes = date.getMinutes().toString().padStart(2, "0");
  return `${dateStr} ${hours}:${minutes}`;
}
