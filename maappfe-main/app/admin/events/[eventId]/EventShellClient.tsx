"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { apiFetch } from "@/lib/apiFetch";
import { EventDataProvider, EventDto, EventSponsor } from "./EventDataContext";
import { AdminHeader } from "../../lib/components/AdminHeader/AdminHeader";
import { Tabs } from "../../lib/components/Tabs/Tabs";
import {
  clearRankingStatusCacheForEvent,
  useRankingStatusMap,
} from "./useRankingStatusMap";
import {
  CalendarIcon,
  ClockIcon,
} from "../../lib/components/Icons";
import {
  patchDashboardMetaEvent,
  refreshDashboardMetaForEvent,
} from "../../lib/utils/eventDashboardMetaCache";

type RankingSubmissionSummary = {
  status: string; // "submitted" | "draft" | ...
  submitted_at?: string | null;
};

type EventSettingsSummary = {
  meeting_day_start?: string | null; // "HH:MM:SS"
  meeting_day_end?: string | null; // "HH:MM:SS"
  two_day_time_option?: string | null;
};

type EventScheduleSummary = {
  meetings?: unknown[];
};

const rankingCache = new Map<string, RankingSubmissionSummary | null>();
// cache key = `${eventId}:${sponsorshipId}`

const EVENT_DISPLAY_LOCALE = "en-US";
const RANDOM_RANKINGS_PAYLOAD = {
  seed: 42,
  status: "submitted",
  max_rank: 15,
  no_replace: false,
};

const STATUS_LABELS: Record<string, string> = {
  draft: "Not Started",
  active: "Live",
  finished: "Finished",
};

function clearRankingSubmissionCacheForEvent(eventId: string) {
  const prefix = `${eventId}:`;

  for (const key of rankingCache.keys()) {
    if (key.startsWith(prefix)) {
      rankingCache.delete(key);
    }
  }
}

function getErrorMessage(error: unknown, fallback: string): string {
  if (error instanceof Error && error.message) {
    return error.message;
  }

  return fallback;
}

function formatEventDate(
  start: string,
  end: string,
  timezone?: string,
): string {
  const timeZone = timezone || "UTC";
  const dateOpts: Intl.DateTimeFormatOptions = {
    month: "long",
    day: "numeric",
    year: "numeric",
    timeZone,
  };

  const startDate = new Date(start);
  const endDate = new Date(end);

  // Check if same day
  const startDateOnly = new Date(
    startDate.getFullYear(),
    startDate.getMonth(),
    startDate.getDate(),
  );
  const endDateOnly = new Date(
    endDate.getFullYear(),
    endDate.getMonth(),
    endDate.getDate(),
  );
  const isSameDay = startDateOnly.getTime() === endDateOnly.getTime();

  if (isSameDay) {
    // Single day: "February 8, 2026"
    return startDate.toLocaleDateString(EVENT_DISPLAY_LOCALE, dateOpts);
  } else {
    // Multi-day: Check if same month/year
    const startMonth = startDate.toLocaleDateString(EVENT_DISPLAY_LOCALE, { month: "long", year: "numeric", timeZone });
    const endMonth = endDate.toLocaleDateString(EVENT_DISPLAY_LOCALE, { month: "long", year: "numeric", timeZone });

    if (startMonth === endMonth) {
      // Same month: "February 8 - 10, 2026"
      const startDay = startDate.toLocaleDateString(EVENT_DISPLAY_LOCALE, {
        day: "numeric",
        timeZone,
      });
      const endDay = endDate.toLocaleDateString(EVENT_DISPLAY_LOCALE, {
        day: "numeric",
        timeZone,
      });
      const year = startDate.toLocaleDateString(EVENT_DISPLAY_LOCALE, {
        year: "numeric",
        timeZone,
      });
      const month = startDate.toLocaleDateString(EVENT_DISPLAY_LOCALE, {
        month: "long",
        timeZone,
      });
      return `${month} ${startDay} - ${endDay}, ${year}`;
    } else {
      // Different months: "February 8 - March 2, 2026"
      const startFormatted = startDate.toLocaleDateString(
        EVENT_DISPLAY_LOCALE,
        { month: "long", day: "numeric", timeZone },
      );
      const endFormatted = endDate.toLocaleDateString(EVENT_DISPLAY_LOCALE, {
        month: "long",
        day: "numeric",
        timeZone,
      });
      const year = startDate.toLocaleDateString(EVENT_DISPLAY_LOCALE, {
        year: "numeric",
        timeZone,
      });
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

function formatMeetingWindow(
  start?: string | null,
  end?: string | null,
): string | null {
  if (!start || !end) return null;
  const startFormatted = formatClockTime(start);
  const endFormatted = formatClockTime(end);
  if (!startFormatted || !endFormatted) return null;
  return `${startFormatted} - ${endFormatted}`;
}

function hasTwoDayPresetOption(value?: string | null): boolean {
  if (!value) return false;
  return /^option_[1-5]$/.test(value.trim());
}

const TABS = [
  { key: "settings", label: "Settings" },
  { key: "sponsors", label: "Sponsors" },
  { key: "delegates", label: "Delegates" },
  { key: "schedule", label: "Schedule" },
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
  const [activeTab, setActiveTab] = useState<string>("settings");
  const [defaultTab, setDefaultTab] = useState<"settings" | "sponsors">("sponsors");
  const [defaultTabResolved, setDefaultTabResolved] = useState(false);

  const [event, setEvent] = useState<EventDto | null>(null);
  const [meetingWindow, setMeetingWindow] = useState<string | null>(null);
  const [meetingsScheduledCount, setMeetingsScheduledCount] =
    useState<number>(0);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);
  const [generating, setGenerating] = useState(false);
  const [generatingRandomRankings, setGeneratingRandomRankings] = useState(false);

  const [rankingCheckLoading, setRankingCheckLoading] = useState(false);
  const [allActiveSponsorsSubmitted, setAllActiveSponsorsSubmitted] = useState<boolean>(false);

  const [exportingDelegatesWorkbook, setExportingDelegatesWorkbook] = useState(false);
  const isDinner = isDinnerEvent(event);

  const { statusMap: rankingStatusMap } = useRankingStatusMap(eventId, event?.sponsors);

  async function checkAllRankingsSubmitted(
    currentEventId: string,
    sponsors: EventSponsor[],
  ) {
    const activeSponsors = sponsors.filter((s) => s.status === "active");
    if (activeSponsors.length === 0) {
      setAllActiveSponsorsSubmitted(true);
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

          const res = await apiFetch(
            `/api/events/${currentEventId}/rankings/${s.id}/`,
          );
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
        }),
      );

      setAllActiveSponsorsSubmitted(missing.length === 0);
    } finally {
      setRankingCheckLoading(false);
    }
  }

  async function loadEvent() {
    setLoading(true);
    setErr(null);
    setDefaultTabResolved(false);
    try {
      const res = await apiFetch(`/api/events/${eventId}`);
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data?.detail || "Failed to load event");
      }
      const ev = await res.json();
      setEvent(ev);
      console.log("Loaded event data:", ev);

      if (isDinnerEvent(ev)) {
        setDefaultTab("sponsors");
      }

      let nextMeetingWindow: string | null = null;
      if (!isDinnerEvent(ev)) {
        try {
          const settingsRes = await apiFetch(`/api/events/${eventId}/settings`);
          if (settingsRes.ok) {
            const settings: EventSettingsSummary = await settingsRes.json();
            nextMeetingWindow = formatMeetingWindow(
              settings?.meeting_day_start,
              settings?.meeting_day_end,
            );
            setDefaultTab(
              hasTwoDayPresetOption(settings?.two_day_time_option)
                ? "sponsors"
                : "settings",
            );
          } else {
            setDefaultTab("settings");
          }
        } catch {
          nextMeetingWindow = null;
          setDefaultTab("settings");
        } finally {
          setDefaultTabResolved(true);
        }
      } else {
        setDefaultTabResolved(true);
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
      } else {
        await checkAllRankingsSubmitted(eventId, ev.sponsors ?? []);
      }
    } catch (error: unknown) {
      setErr(getErrorMessage(error, "Error loading event"));
      setMeetingWindow(null);
      setMeetingsScheduledCount(0);
      setDefaultTab("settings");
      setDefaultTabResolved(true);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadEvent();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [eventId]);

  // Determine active tab from pathname and redirect event root to the default tab.
  useEffect(() => {
    const basePath = `/admin/events/${eventId}`;
    const normalizedPathname = pathname.replace(/\/+$/, "");
    const isEventRoot = normalizedPathname === basePath;

    if (isEventRoot) {
      if (!defaultTabResolved) return;
      setActiveTab(defaultTab);
      router.replace(`${basePath}/${defaultTab}`);
      return;
    }

    if (pathname.includes("/settings")) {
      if (isDinner) {
        setActiveTab("sponsors");
        router.replace(`${basePath}/sponsors`);
        return;
      }
      setActiveTab("settings");
    } else if (pathname.includes("/sponsors")) {
      setActiveTab("sponsors");
    } else if (pathname.includes("/delegates")) {
      setActiveTab("delegates");
    } else if (pathname.includes("/schedule")) {
      if (isDinner) {
        setActiveTab(defaultTab);
        router.replace(`${basePath}/${defaultTab}`);
        return;
      }
      setActiveTab("schedule");
    } else {
      setActiveTab(defaultTab);
    }
  }, [defaultTab, defaultTabResolved, eventId, isDinner, pathname, router]);

  const isRankingPage = pathname.includes("/rankings/");
  const isDelegateProfilePage =
    /\/admin\/events\/[^/]+\/delegates\/[^/]+$/.test(pathname);
  const useMinimalEventShell = isRankingPage || isDelegateProfilePage;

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
    } catch (error: unknown) {
      alert(getErrorMessage(error, "Error generating schedule"));
    } finally {
      setGenerating(false);
    }
  }

  async function onGenerateRandomRankings() {
    setGeneratingRandomRankings(true);
    try {
      const res = await apiFetch(
        `/api/events/${eventId}/generate-random-rankings`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(RANDOM_RANKINGS_PAYLOAD),
        },
      );

      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data?.detail || "Failed to generate random rankings");
      }

      clearRankingSubmissionCacheForEvent(eventId);
      clearRankingStatusCacheForEvent(eventId);
      void refreshDashboardMetaForEvent(eventId);
      await loadEvent();
      alert("Random rankings generated successfully.");
    } catch (error: unknown) {
      alert(getErrorMessage(error, "Error generating random rankings"));
    } finally {
      setGeneratingRandomRankings(false);
    }
  }

  async function onExportDelegatesWorkbook() {
    setExportingDelegatesWorkbook(true);
    try {
      const res = await apiFetch(`/api/events/${eventId}/delegates-export`);
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data?.detail || "Failed to export delegates workbook");
      }

      const blob = await res.blob();
      const disposition = res.headers.get("content-disposition");
      const filenameMatch = disposition?.match(/filename\*?=(?:UTF-8''|"?)([^\";]+)/i);
      const decodedFilename = filenameMatch?.[1]
        ? decodeURIComponent(filenameMatch[1].replace(/"/g, ""))
        : null;
      const filename = decodedFilename || `delegates-${eventId}.xlsx`;

      const downloadUrl = window.URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = downloadUrl;
      link.download = filename.endsWith(".xlsx") ? filename : `${filename}.xlsx`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(downloadUrl);
    } catch (error: unknown) {
      alert(getErrorMessage(error, "Error exporting delegates workbook"));
    } finally {
      setExportingDelegatesWorkbook(false);
    }
  }

  const statusLabel = event ? (STATUS_LABELS[event.status] ?? event.status) : "";
  const canGenerate =
    !isDinner &&
    event?.status === "active" &&
    allActiveSponsorsSubmitted &&
    !rankingCheckLoading;
  const tabs = isDinner
    ? TABS.filter((tab) => tab.key !== "settings" && tab.key !== "schedule")
    : TABS;

  // Calculate metrics
  const metrics = useMemo(() => {
    if (!event) {
      return {
        sponsorsCount: 0,
        delegatesCount: 0,
        rankingsSubmittedCount: 0,
        meetingsScheduledCount: 0,
      };
    }

    // Calculate rankings submitted count from ranking status map
    const rankingsSubmitted = Object.values(rankingStatusMap).filter(
      (status) => status === "submitted",
    ).length;

    return {
      sponsorsCount: event.sponsors?.length || 0,
      delegatesCount: event.delegates?.length || 0,
      rankingsSubmittedCount: rankingsSubmitted,
      meetingsScheduledCount,
    };
  }, [event, rankingStatusMap, meetingsScheduledCount]);

  const handleTabChange = (key: string) => {
    setActiveTab(key);
    // Navigate to the appropriate route
    const basePath = `/admin/events/${eventId}`;
    router.push(`${basePath}/${key}`);
  };

  if (useMinimalEventShell) {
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
            {children}
          </div>
        </div>
      </EventDataProvider>
    );
  }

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
          {/* Event name and code - justify-between */}
          <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
            <div className="min-w-0 flex-1">
              <Link
                href="/admin"
                className="text-sm text-blue-700 hover:underline"
              >
                ← Back to Dashboard
              </Link>
              <h1 className="text-2xl sm:text-3xl font-semibold text-gray-900 mt-1 break-words">
                {loading ? "Loading…" : (event?.name ?? "Event")}
              </h1>

              {/* Date below */}
              {event && (
                <div className="mt-2 text-xs sm:text-sm text-gray-600 flex items-center gap-2 flex-wrap">
                  <CalendarIcon />
                  <div className="whitespace-nowrap">
                    {formatEventDate(
                      event.start_date,
                      event.end_date,
                    )}
                  </div>
                  {meetingWindow && (
                    <>
                      <div>{"\u00A0\u00A0|\u00A0\u00A0"}</div>
                      <ClockIcon />
                      <div className="whitespace-nowrap">{meetingWindow}</div>
                    </>
                  )}
                </div>
              )}
            </div>
            {event && (
              <div className="w-full flex flex-wrap items-center gap-2 lg:w-auto lg:justify-end lg:flex-shrink-0">
                {!isDinner ? (
                <button
                  className={`flex items-center justify-center gap-2 rounded-full border border-amber-300 bg-amber-50 px-4 sm:px-6 py-2 sm:py-3 text-sm sm:text-base font-semibold text-amber-900 whitespace-nowrap transition-colors hover:bg-amber-100 ${generatingRandomRankings ? "opacity-60 cursor-not-allowed" : ""
                    }`}
                  disabled={generatingRandomRankings}
                  onClick={onGenerateRandomRankings}
                >
                  {generatingRandomRankings
                    ? "Generating Rankings…"
                    : "Generate Random Rankings"}
                </button>
                ) : null}
                <button
                  className="flex items-center justify-center gap-2 rounded-full border border-[#0D5EBF] bg-white px-4 sm:px-6 py-2 sm:py-3 text-sm font-semibold text-[#0D5EBF] hover:bg-gray-50 whitespace-nowrap transition-colors"
                  onClick={() =>
                    alert("NAW report download - hook up when endpoint exists")
                  }
                >
                  NAW Report
                  <svg
                    xmlns="http://www.w3.org/2000/svg"
                    width="20"
                    height="20"
                    viewBox="0 0 20 20"
                    fill="none"
                    aria-hidden
                  >
                    <path
                      d="M0.625 12.375C0.970178 12.375 1.25 12.6549 1.25 13L1.25 16.125C1.25 16.8154 1.80964 17.375 2.5 17.375L17.5 17.375C18.1904 17.375 18.75 16.8154 18.75 16.125V13C18.75 12.6549 19.0298 12.375 19.375 12.375C19.7202 12.375 20 12.6549 20 13V16.125C20 17.5057 18.8807 18.625 17.5 18.625L2.5 18.625C1.11929 18.625 0 17.5057 0 16.125L0 13C0 12.6549 0.279822 12.375 0.625 12.375Z"
                      fill="#0D5EBF"
                    />
                    <path
                      d="M9.55806 14.8169C9.80214 15.061 10.1979 15.061 10.4419 14.8169L14.1919 11.0669C14.436 10.8229 14.436 10.4271 14.1919 10.1831C13.9479 9.93898 13.5521 9.93898 13.3081 10.1831L10.625 12.8661L10.625 1.875C10.625 1.52982 10.3452 1.25 10 1.25C9.65482 1.25 9.375 1.52982 9.375 1.875L9.375 12.8661L6.69194 10.1831C6.44786 9.93898 6.05214 9.93898 5.80806 10.1831C5.56398 10.4271 5.56398 10.8229 5.80806 11.0669L9.55806 14.8169Z"
                      fill="#0D5EBF"
                    />
                  </svg>
                </button>
                <button
                  type="button"
                  className={`flex items-center justify-center gap-2 rounded-full border border-gray-300 px-4 sm:px-6 py-2 sm:py-3 text-sm sm:text-base font-semibold text-gray-800 hover:bg-gray-50 whitespace-nowrap transition-colors ${exportingDelegatesWorkbook ? "opacity-60 cursor-not-allowed" : ""
                    }`}
                  disabled={exportingDelegatesWorkbook}
                  onClick={onExportDelegatesWorkbook}
                >
                  {exportingDelegatesWorkbook ? "Exporting…" : "Export Delegate XLSX"}
                </button>
                {!isDinner ? (
                <div className="relative group">
                  <button
                    className={`btn-primary whitespace-nowrap ${
                      canGenerate && !generating
                        ? ""
                        : "opacity-60 cursor-not-allowed"
                    }`}
                    disabled={!canGenerate || generating}
                    onClick={onGenerateSchedule}
                  >
                    {generating ? "Generating…" : "Generate Schedule →"}
                  </button>
                  {!canGenerate && !generating && (
                    <div className="absolute bottom-full left-1/2 transform -translate-x-1/2 mb-2 px-3 py-2 bg-gray-900 text-white text-xs rounded-md whitespace-nowrap opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none z-10">
                      Generate Schedule is disabled until all active sponsors
                      submit rankings
                      <div className="absolute top-full left-1/2 transform -translate-x-1/2 -mt-1 border-4 border-transparent border-t-gray-900"></div>
                    </div>
                  )}
                </div>
                ) : null}
              </div>
            )}
          </div>

          {/* Metrics block */}
          <div className={`mt-6 sm:mt-8 grid grid-cols-2 gap-3 sm:gap-4 ${isDinner ? "md:grid-cols-2" : "md:grid-cols-4"}`}>
            <div className="card-container p-3 sm:p-4">
              <div className="text-xs sm:text-sm text-primary font-semibold">
                Sponsors
              </div>
              <div className="mt-1 text-2xl sm:text-3xl font-bold text-gray-900">
                {loading ? "—" : metrics.sponsorsCount}
              </div>
            </div>
            <div className="card-container p-3 sm:p-4">
              <div className="text-xs sm:text-sm text-primary font-semibold">
                Delegates
              </div>
              <div className="mt-1 text-2xl sm:text-3xl font-bold text-gray-900">
                {loading ? "—" : metrics.delegatesCount}
              </div>
            </div>
            {!isDinner ? (
            <div className="card-container p-3 sm:p-4">
              <div className="text-xs sm:text-sm text-primary font-semibold">
                Rankings Submitted
              </div>
              <div className="mt-1 text-2xl sm:text-3xl font-bold text-gray-900">
                {loading ? "—" : metrics.rankingsSubmittedCount}
              </div>
            </div>
            ) : null}
            {!isDinner ? (
            <div className="card-container p-3 sm:p-4">
              <div className="text-xs sm:text-sm text-primary font-semibold">
                Meetings Scheduled
              </div>
              <div className="mt-1 text-2xl sm:text-3xl font-bold text-gray-900">
                {loading ? "—" : metrics.meetingsScheduledCount}
              </div>
            </div>
            ) : null}
          </div>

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
