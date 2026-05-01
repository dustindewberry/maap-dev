"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { apiFetch } from "@/lib/apiFetch";
import { EventDataProvider, EventDto } from "./EventDataContext";
import { AdminHeader } from "../../lib/components/AdminHeader/AdminHeader";
import { Tabs } from "../../lib/components/Tabs/Tabs";
import { useRankingStatusMap } from "./useRankingStatusMap";
import { CalendarIcon, ClockIcon, CloseIconBlue } from "../../lib/components/Icons";
import { patchDashboardMetaEvent } from "../../lib/utils/eventDashboardMetaCache";

type RankingSubmissionSummary = {
  status: string; // "submitted" | "draft" | ...
  submitted_at?: string | null;
};

type EventSettingsSummary = {
  meeting_day_start?: string | null; // "HH:MM:SS"
  meeting_day_end?: string | null; // "HH:MM:SS"
};

type EventScheduleSummary = {
  meetings?: unknown[];
};

const rankingCache = new Map<string, RankingSubmissionSummary | null>();
// cache key = `${eventId}:${sponsorshipId}`

const STATUS_LABELS: Record<string, string> = {
  draft: "Not Started",
  active: "Live",
  finished: "Finished",
};

const EVENT_DISPLAY_LOCALE = "en-US";


function formatEventDate(start: string, end: string): string {
  const dateOpts: Intl.DateTimeFormatOptions = {
    month: "long",
    day: "numeric",
    year: "numeric",
  };

  const startDate = new Date(start);
  const endDate = new Date(end);
  
  // Check if same day
  const startDateOnly = new Date(startDate.getFullYear(), startDate.getMonth(), startDate.getDate());
  const endDateOnly = new Date(endDate.getFullYear(), endDate.getMonth(), endDate.getDate());
  const isSameDay = startDateOnly.getTime() === endDateOnly.getTime();

  if (isSameDay) {
    // Single day: "February 8, 2026"
    return startDate.toLocaleDateString(EVENT_DISPLAY_LOCALE, dateOpts);
  } else {
    // Multi-day: Check if same month/year
    const startMonth = startDate.toLocaleDateString(EVENT_DISPLAY_LOCALE, { month: "long", year: "numeric" });
    const endMonth = endDate.toLocaleDateString(EVENT_DISPLAY_LOCALE, { month: "long", year: "numeric" });
    
    if (startMonth === endMonth) {
      // Same month: "February 8 - 10, 2026"
      const startDay = startDate.toLocaleDateString(EVENT_DISPLAY_LOCALE, { day: "numeric" });
      const endDay = endDate.toLocaleDateString(EVENT_DISPLAY_LOCALE, { day: "numeric" });
      const year = startDate.toLocaleDateString(EVENT_DISPLAY_LOCALE, { year: "numeric" });
      const month = startDate.toLocaleDateString(EVENT_DISPLAY_LOCALE, { month: "long" });
      return `${month} ${startDay} - ${endDay}, ${year}`;
    } else {
      // Different months: "February 8 - March 2, 2026"
      const startFormatted = startDate.toLocaleDateString(EVENT_DISPLAY_LOCALE, { month: "long", day: "numeric" });
      const endFormatted = endDate.toLocaleDateString(EVENT_DISPLAY_LOCALE, { month: "long", day: "numeric" });
      const year = startDate.toLocaleDateString(EVENT_DISPLAY_LOCALE, { year: "numeric" });
      return `${startFormatted} - ${endFormatted}, ${year}`;
    }
  }
}

function formatClockTime(rawTime: string): string {
  const [hourPart = "0", minutePart = "0"] = rawTime.split(":");
  const hour24 = Number(hourPart);
  const minute = Number(minutePart);

  if (!Number.isFinite(hour24) || !Number.isFinite(minute)) return "";

  const hour12 = hour24 % 12 || 12;
  const ampm = hour24 >= 12 ? "PM" : "AM";
  return `${hour12}:${String(minute).padStart(2, "0")} ${ampm}`;
}

function formatMeetingWindow(start?: string | null, end?: string | null): string | null {
  if (!start || !end) return null;
  const startFormatted = formatClockTime(start);
  const endFormatted = formatClockTime(end);
  if (!startFormatted || !endFormatted) return null;
  return `${startFormatted} - ${endFormatted}`;
}

const TABS = [
  { key: "description", label: "Event Details" },
  { key: "sponsors", label: "Sponsors" },
  { key: "delegates", label: "Delegates" },
  { key: "speakers", label: "Speakers" },
  { key: "schedule", label: "Schedule" },
  { key: "location", label: "Location" },
];

function isDinnerEvent(event: EventDto | null): boolean {
  return event?.event_type?.toLowerCase() === "dinner";
}

export default function EventShellClient({
  eventId,
  children,
}: {
  eventId: string;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<string>("description");

  const [event, setEvent] = useState<EventDto | null>(null);
  const [meetingWindow, setMeetingWindow] = useState<string | null>(null);
  const [meetingsScheduledCount, setMeetingsScheduledCount] = useState<number>(0);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);
  const [generating, setGenerating] = useState(false);
  
  const [rankingCheckLoading, setRankingCheckLoading] = useState(false);
  const [allActiveSponsorsSubmitted, setAllActiveSponsorsSubmitted] = useState<boolean>(false);
  const [missingRankingSponsorIds, setMissingRankingSponsorIds] = useState<string[]>([]);
  const isDinner = isDinnerEvent(event);
  
  const { statusMap: rankingStatusMap } = useRankingStatusMap(eventId, event?.sponsors);

  async function checkAllRankingsSubmitted(currentEventId: string, sponsors: any[]) {
    const activeSponsors = sponsors.filter((s) => s.status === "active");
    if (activeSponsors.length === 0) {
      setAllActiveSponsorsSubmitted(true);
      setMissingRankingSponsorIds([]);
      return;
    }

    setRankingCheckLoading(true);
    try {
      const missing: string[] = [];

      // Fetch all in parallel (with caching)
      await Promise.all(
        activeSponsors.map(async (s) => {
          const key = `${currentEventId}:${s.id}`;
          if (rankingCache.has(key)) {
            const cached = rankingCache.get(key);
            if (!cached || cached.status !== "submitted") missing.push(s.id);
            return;
          }

          const res = await apiFetch(`/api/events/${currentEventId}/rankings/${s.id}/`);
          if (!res.ok) {
            // 404 / not found / not submitted yet -> treat as missing
            rankingCache.set(key, null);
            missing.push(s.id);
            return;
          }

          const data = await res.json().catch(() => ({}));
          const summary: RankingSubmissionSummary = {
            status: data?.status ?? "",
            submitted_at: data?.submitted_at ?? null,
          };
          rankingCache.set(key, summary);

          if (summary.status !== "submitted") missing.push(s.id);
        })
      );

      setMissingRankingSponsorIds(missing);
      setAllActiveSponsorsSubmitted(missing.length === 0);
    } finally {
      setRankingCheckLoading(false);
    }
  }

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

      let nextMeetingWindow: string | null = null;
      try {
        const settingsRes = await apiFetch(`/api/events/${eventId}/settings`);
        if (settingsRes.ok) {
          const settings: EventSettingsSummary = await settingsRes.json();
          nextMeetingWindow = formatMeetingWindow(
            settings?.meeting_day_start,
            settings?.meeting_day_end
          );
        }
      } catch {
        nextMeetingWindow = null;
      }
      setMeetingWindow(nextMeetingWindow);

      let nextMeetingsCount = 0;
      if (!isDinnerEvent(ev)) {
        try {
          const scheduleRes = await apiFetch(`/api/events/${eventId}/schedule`);
          if (scheduleRes.ok) {
            const scheduleData: EventScheduleSummary = await scheduleRes.json();
            nextMeetingsCount = Array.isArray(scheduleData?.meetings)
              ? scheduleData.meetings.length
              : 0;
          }
        } catch {
          nextMeetingsCount = 0;
        }
      }
      setMeetingsScheduledCount(nextMeetingsCount);

      if (isDinnerEvent(ev)) {
        setAllActiveSponsorsSubmitted(true);
        setMissingRankingSponsorIds([]);
      } else {
        await checkAllRankingsSubmitted(eventId, ev.sponsors ?? []);
      }
    } catch (e: any) {
      setErr(e?.message || "Error loading event");
      setMeetingWindow(null);
      setMeetingsScheduledCount(0);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadEvent();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [eventId]);

  // Determine active tab from pathname
  useEffect(() => {
    if (pathname.includes("/sponsors")) {
      setActiveTab("sponsors");
    } else if (pathname.includes("/delegates")) {
      setActiveTab("delegates");
    } else if (pathname.includes("/speakers")) {
      setActiveTab("speakers");
    } else if (pathname.includes("/schedule")) {
      if (isDinner) {
        setActiveTab("description");
        router.replace(`/admin/event-details/${eventId}`);
        return;
      }
      setActiveTab("schedule");
    } else if (pathname.includes("/location")) {
      setActiveTab("location");
    } else {
      setActiveTab("description");
    }
  }, [eventId, isDinner, pathname, router]);

  async function onGenerateSchedule() {
    setGenerating(true);
    try {
      const res = await apiFetch(`/api/events/${eventId}/generate-schedule`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
      });

      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data?.detail || "Failed to generate schedule");
      }

      patchDashboardMetaEvent(eventId, { scheduleGenerated: true });
      await loadEvent();
      alert("Schedule generated successfully.");
    } catch (e: any) {
      alert(e?.message || "Error generating schedule");
    } finally {
      setGenerating(false);
    }
  }

  const statusLabel = event ? (STATUS_LABELS[event.status] ?? event.status) : "";
  const canGenerate =
    !isDinner &&
    event?.status === "active" &&
    allActiveSponsorsSubmitted &&
    !rankingCheckLoading;
  const tabs = isDinner ? TABS.filter((tab) => tab.key !== "schedule") : TABS;

  const handleTabChange = (key: string) => {
    setActiveTab(key);
    // Navigate to the appropriate route
    const basePath = `/admin/event-details/${eventId}`;
    if (key === "description") {
      router.push(basePath);
    } else {
      router.push(`${basePath}/${key}`);
    }
  };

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

        {/* Background Image Section */}
        <div 
          className="w-full h-50 sm:h-64 md:h-74 bg-cover bg-center bg-no-repeat relative"
          style={{
            backgroundImage: 'url(/images/eventStandartBg.png)',
            backgroundSize: 'contain',
          }}
        />

        <div className="mx-auto max-w-7xl px-4 sm:px-6 py-6 sm:py-8">

          {/* Event name and code - justify-between */}
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div className="min-w-0 flex-1">
              <Link href="/admin" className="text-sm text-blue-700 hover:underline">
                ← Back to Dashboard
              </Link>
              <h1 className="text-2xl sm:text-3xl font-semibold text-gray-900 mt-1 break-words">
                {loading ? "Loading…" : event?.name ?? "Event"}
              </h1>

              {/* Date below */}
              {event && (
                <div className="mt-2 text-xs sm:text-sm text-gray-600 flex items-center gap-2 flex-wrap">
                  <CalendarIcon />
                  <div className="whitespace-nowrap">{formatEventDate(event.start_date, event.end_date)}</div>
                  {meetingWindow && (
                    <>
                      <div>{"\u00A0\u00A0|\u00A0\u00A0"}</div>
                      <ClockIcon />
                      <div className="whitespace-nowrap">{meetingWindow}</div>
                    </>
                  )}
                </div>
              )}

              {/* Description */}
              {event && (
                <div className="mt-4 text-sm sm:text-base text-gray-700">
                  Digital Transformation is an ongoing journey for today's C-Suite leaders, and our best advice is to not trek it alone. Our Transformational CHRO Assembly is set to be a groundbreaking opportunity for Global Chief Human Resource Officers to meet face-to-face and connect on the current trends & challenges the industry is facing.
                </div>
              )}
            </div>
            {event && (
              <div className="flex flex-col gap-2 flex-shrink-0">
                <button
                  className="flex items-center justify-center gap-2 rounded-full border border-primary text-primary px-4 sm:px-6 py-2 sm:py-3 hover:bg-gray-50 text-sm sm:text-base whitespace-nowrap"
                  onClick={() => alert("Time functionality - to be implemented")}
                >
                  Block Time
                  <CloseIconBlue />
                </button>
                {!isDinner ? (
                <button
                  className={`btn-primary whitespace-nowrap ${canGenerate && !generating ? "" : "opacity-50 cursor-not-allowed"
                    }`}
                  disabled={!canGenerate || generating}
                  onClick={onGenerateSchedule}
                >
                  {generating ? "Generating…" : "Generate Schedule"}
                </button>
                ) : null}
              </div>
            )}
          </div>

          {/* Tabs */}
          <div className="mt-6 sm:mt-8">
            <Tabs
              tabs={tabs}
              activeTab={activeTab}
              onTabChange={handleTabChange}
            />
          </div>

          {/* Error display */}
          {!loading && err && (
            <div className="mt-4 text-sm text-red-600">
              {err}{" "}
              <button className="underline" onClick={loadEvent}>
                Retry
              </button>
            </div>
          )}

          {/* Tab content */}
          <div className="mt-6">{children}</div>
        </div>
      </div>
    </EventDataProvider>
  );
}
