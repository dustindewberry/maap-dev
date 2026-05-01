"use client";

import Link from "next/link";
import type { EventDto } from "../../types/events";
import {
  formatDateRange,
  isOngoingEvent,
  isPastEvent as isEventInPast,
} from "../../utils/events";
import { CheckIconSmall, XIcon } from "../Icons";

interface EventCardProps {
  event: EventDto;
}

/** Double-check mark — use when ranking window is closed (all submitted). */
function RankingClosedIcon() {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden>
      <path
        d="M8.96966 4.96967C9.26256 4.67678 9.73743 4.67678 10.0303 4.96967C10.3196 5.25897 10.3232 5.72582 10.041 6.01947L6.04876 11.0097C6.043 11.0169 6.03685 11.0238 6.03032 11.0303C5.73743 11.3232 5.26256 11.3232 4.96966 11.0303L2.32322 8.38388C2.03032 8.09099 2.03032 7.61612 2.32322 7.32322C2.61611 7.03033 3.09098 7.03033 3.38388 7.32322L5.4774 9.41674L8.94977 4.9921C8.95595 4.98424 8.96259 4.97674 8.96966 4.96967Z"
        fill="#7F5E00"
      />
      <path
        d="M8.04924 10.1099L8.96966 11.0303C9.26256 11.3232 9.73743 11.3232 10.0303 11.0303C10.0368 11.0238 10.043 11.0169 10.0488 11.0097L14.041 6.01947C14.3232 5.72582 14.3196 5.25897 14.0303 4.96967C13.7374 4.67678 13.2626 4.67678 12.9697 4.96967C12.9626 4.97674 12.9559 4.98424 12.9498 4.9921L9.4774 9.41674L8.99205 8.9314L8.04924 10.1099Z"
        fill="#7F5E00"
      />
    </svg>
  );
}

// Calendar icon SVG component
function CalendarIcon({ fill }: { fill: string }) {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 12 12" fill="none">
      <path
        d="M2.625 0C2.83211 0 3 0.167893 3 0.375V0.75H9V0.375C9 0.167893 9.16789 0 9.375 0C9.58211 0 9.75 0.167893 9.75 0.375V0.75H10.5C11.3284 0.75 12 1.42157 12 2.25V10.5C12 11.3284 11.3284 12 10.5 12H1.5C0.671573 12 0 11.3284 0 10.5V2.25C0 1.42157 0.671573 0.75 1.5 0.75H2.25V0.375C2.25 0.167893 2.41789 0 2.625 0ZM0.75 3V10.5C0.75 10.9142 1.08579 11.25 1.5 11.25H10.5C10.9142 11.25 11.25 10.9142 11.25 10.5V3H0.75Z"
        fill={fill}
      />
    </svg>
  );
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

// Get label style based on days left
function getDaysLeftLabelStyle(daysLeft: number | null) {
  if (daysLeft === null) {
    return {
      textColor: "#383A42",
      bgColor: "#EDEEF1",
      label: "No date",
    };
  }
  
  // Handle past events
  if (daysLeft < 0) {
    const daysAgo = Math.abs(daysLeft);
    return {
      textColor: "#383A42",
      bgColor: "#EDEEF1",
      label: `${daysAgo} ${daysAgo === 1 ? "day" : "days"} ago`,
    };
  }
  
  // Handle future events
  if (daysLeft <= 5) {
    return {
      textColor: "#9F1A1A",
      bgColor: "#FFE0E0",
      label: `${daysLeft} ${daysLeft === 1 ? "day" : "days"} left`,
    };
  } else if (daysLeft <= 8) {
    return {
      textColor: "#7F5E00",
      bgColor: "#FFF4CC",
      label: `${daysLeft} days left`,
    };
  } else {
    return {
      textColor: "#15803D",
      bgColor: "#E3F5EA",
      label: `${daysLeft} days left`,
    };
  }
}

export function EventCard({
  event,
}: EventCardProps) {
  const dateLabel = formatDateRange(event.start_date, event.end_date);
  const daysLeft = calculateDaysLeft(event.start_date);
  const isOngoing = isOngoingEvent(event);
  const isPastEvent = isEventInPast(event);
  const labelStyle = isOngoing
    ? {
        textColor: "#7F5E00",
        bgColor: "#FFF4CC",
        label: "Ongoing",
      }
    : getDaysLeftLabelStyle(daysLeft);
  const eventAny = event as EventDto & Record<string, unknown>;
  const isDinner = event.event_type?.toLowerCase() === "dinner";

  const rankingOpen =
    typeof eventAny.ranking_open === "boolean"
      ? eventAny.ranking_open
      : typeof eventAny.ranking_status === "string"
        ? eventAny.ranking_status.toLowerCase() === "open"
        : event.status === "active";

  const scheduleGenerated =
    typeof eventAny.schedule_generated === "boolean"
      ? eventAny.schedule_generated
      : typeof eventAny.is_schedule_generated === "boolean"
        ? eventAny.is_schedule_generated
        : typeof eventAny.has_schedule === "boolean"
          ? eventAny.has_schedule
          : typeof eventAny.schedule_status === "string"
            ? eventAny.schedule_status.toLowerCase() === "generated"
            : false;

  return (
    <div className="rounded-xl border-[#EDEEF1] hover:border-primary transition-all duration-300 border-1 bg-white p-3 flex flex-col lg:flex-row items-start lg:items-center justify-between">
      <div className="min-w-0 flex-1 mb-3 lg:mb-0 lg:p-3 pe-0 w-full">
        {/* Mobile: Event name and code */}
        <div className="flex items-center justify-between md:hidden mb-2">
          <Link href={`/admin/events/${event.id}`} className="max-w-[60%] min-w-0">
            <h4 className="h4-general text-lg font-semibold text-gray-900 line-clamp-2 break-words">
              {event.name}
            </h4>
          </Link>
          <div className="flex items-center gap-0">
            <span className="inline-flex rounded-sm bg-gray-100 px-2 py-1 text-xs text-gray-600">
              Event{/*  TODO: Add event code */}
            </span> 
          </div>
        </div>

        {/* Desktop: Event name and code */}
        <Link href={`/admin/events/${event.id}`} className="hidden md:block">
          <div className="flex items-center gap-2">
            <h4 className="h4-general text-lg font-semibold text-gray-900 truncate max-w-1/2 lg:max-w-full">
              {event.name}
            </h4>
            <span className="inline-flex rounded-full bg-gray-100 px-2 py-0.5 text-xs text-gray-600">
             event{/*  TODO: Add event code */}
            </span> 
          </div>
          <div className="mt-2 text-sm text-gray-500">{dateLabel}</div>
        </Link>

        {/* Mobile: Date label */}
        <div className="flex items-center justify-between mt-2 text-sm text-gray-500 md:hidden">
          {dateLabel}
        </div>
      </div>

      {/* Desktop statuses */}
      <div className="hidden md:block text-right text-xs sm:text-sm text-gray-600 space-y-1">
        <div className="flex justify-end">
          <span
            className="inline-flex items-center gap-2 rounded px-2 py-1 text-xs font-semibold"
            style={{
              color: labelStyle.textColor,
              backgroundColor: labelStyle.bgColor,
            }}
          >
            <CalendarIcon fill={labelStyle.textColor} />
            {labelStyle.label}
          </span>
        </div>
        {!isPastEvent && !isDinner ? (
          <div className="text-right text-xs sm:text-sm text-gray-600 space-y-1">
            <div className="flex items-center gap-1.5 justify-end">
              <span className="inline-flex h-4 w-4 shrink-0 items-center justify-center">
                {rankingOpen ? <CheckIconSmall /> : <RankingClosedIcon />}
              </span>
              <span>{rankingOpen ? "Ranking Open" : "Ranking Closed"}</span>
            </div>
            <div className="flex items-center gap-1.5 justify-end">
              <span className="inline-flex h-4 w-4 items-center justify-center">
                {scheduleGenerated ? <CheckIconSmall /> : <XIcon />}
              </span>
              <span>{scheduleGenerated ? "Schedule Generated" : "Schedule Pending"}</span>
            </div>
          </div>
        ) : null}
      </div>

      {/* Mobile statuses */}
      <div className="md:hidden w-full mt-2">
        <div className="text-left text-xs text-gray-600 space-y-1">
          <div className="flex">
            <span
              className="inline-flex items-center gap-2 rounded px-2 py-1 text-xs font-semibold"
              style={{
                color: labelStyle.textColor,
                backgroundColor: labelStyle.bgColor,
              }}
            >
              <CalendarIcon fill={labelStyle.textColor} />
              {labelStyle.label}
            </span>
          </div>
          {!isPastEvent && !isDinner ? (
            <>
              <div className="flex items-center gap-1.5">
                <span className="inline-flex h-4 w-4 shrink-0 items-center justify-center">
                  {rankingOpen ? <CheckIconSmall /> : <RankingClosedIcon />}
                </span>
                <span>{rankingOpen ? "Ranking Open" : "Ranking Closed"}</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="inline-flex h-4 w-4 items-center justify-center">
                  {scheduleGenerated ? <CheckIconSmall /> : <XIcon />}
                </span>
                <span>{scheduleGenerated ? "Schedule Generated" : "Schedule Pending"}</span>
              </div>
            </>
          ) : null}
        </div>
      </div>
    </div>
  );
}
