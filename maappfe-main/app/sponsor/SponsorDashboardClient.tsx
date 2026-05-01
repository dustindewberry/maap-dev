"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { apiFetch } from "@/lib/apiFetch";
import { setAccessToken } from "@/lib/authStore";
import { AdminHeader } from "../admin/lib/components/AdminHeader/AdminHeader";
import { Tabs } from "../admin/lib/components/Tabs/Tabs";
import { SearchInput } from "../admin/lib/components/SearchInput/SearchInput";
import { useEventFilters } from "../admin/lib/hooks/useEventFilters";
import type { EventDto, TabKey } from "../admin/lib/types/events";
import { CheckIconSmall, ForwardArrowIcon, XIcon } from "../admin/lib/components/Icons";
import { formatDateRange } from "../admin/lib/utils/events";

type SponsorEventTrack = {
  id: string;
  name: string;
  order: number;
  display_name: string;
};

type SponsorEventDto = Omit<EventDto, "tracks"> & {
  tracks: SponsorEventTrack[];
  sponsorship_id: string;
  sponsorship_level_name: string;
  sponsor_company_name: string;
  // Optional fields from the sponsor events list endpoint
  is_paid_in_full?: boolean;
  is_paid?: boolean;
  payment_status?: string;
  ranking_status?: string;
  ranking_submission_id?: string;
  ranking_submission_status?: string;
  can_submit_ranking?: boolean;
};

const TABS = [
  { key: "upcoming", label: "Upcoming Events" },
  { key: "past", label: "Past Events" },
  { key: "dinners", label: "Dinners" },
];

function asString(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function asNumber(value: unknown): number {
  return typeof value === "number" ? value : 0;
}

function asBool(value: unknown): boolean {
  return typeof value === "boolean" ? value : false;
}

function asOptionalBool(value: unknown): boolean | undefined {
  if (typeof value === "boolean") return value;
  if (typeof value === "string") {
    const normalized = value.trim().toLowerCase();
    if (normalized === "true") return true;
    if (normalized === "false") return false;
  }
  return undefined;
}

function isRankingComplete(event: SponsorEventDto): boolean {
  const rankingStatus = (event.ranking_status || "").toLowerCase();
  const rankingSubmissionStatus = (event.ranking_submission_status || "").toLowerCase();
  const hasRankingSubmission = Boolean((event.ranking_submission_id || "").trim());

  return (
    rankingStatus.includes("submitted") ||
    rankingStatus.includes("complete") ||
    rankingStatus.includes("confirmed") ||
    rankingSubmissionStatus.includes("submitted") ||
    rankingSubmissionStatus.includes("complete") ||
    rankingSubmissionStatus.includes("confirmed") ||
    hasRankingSubmission
  );
}

function isDinnerEvent(event: Pick<SponsorEventDto, "event_type">): boolean {
  return event.event_type?.toLowerCase() === "dinner";
}

function readList(data: unknown): unknown[] {
  if (Array.isArray(data)) return data;
  if (data && typeof data === "object") {
    const obj = data as Record<string, unknown>;
    if (Array.isArray(obj.results)) return obj.results;
  }
  return [];
}

function getSponsorTrackDisplayName(track: Record<string, unknown>): string {
  return (
    asString(track.resolved_display_name) ||
    asString(track.display_name) ||
    asString(track.track_resolved_display_name) ||
    asString(track.track_display_name) ||
    asString(track.name) ||
    asString(track.track_name) ||
    asString(track.track_id)
  );
}

function getSponsorTrackName(track: Record<string, unknown>): string {
  return asString(track.name) || asString(track.track_name) || asString(track.track_id);
}

function getSponsorEventTitle(event: SponsorEventDto): string {
  const trackLabels = Array.from(
    new Set(event.tracks.map((track) => track.display_name || track.name).filter(Boolean))
  );

  return trackLabels.length > 0 ? trackLabels.join(", ") : event.name;
}

function getSponsorEventSubtitle(event: SponsorEventDto): string {
  const dateText =
    event.start_date && event.end_date
      ? formatDateRange(event.start_date, event.end_date)
      : "Date is not set";
  const trackLabels = Array.from(
    new Set(event.tracks.map((track) => track.name || track.id).filter(Boolean))
  );

  return trackLabels.length > 0 ? `${dateText} | ${trackLabels.join(", ")}` : dateText;
}

function mapSponsorEvent(raw: unknown): SponsorEventDto | null {
  if (!raw || typeof raw !== "object") return null;
  const row = raw as Record<string, unknown>;

  const sponsorshipId = asString(row.id);
  const conferenceId = asString(row.conference_id);
  if (!sponsorshipId || !conferenceId) return null;

  const tracksRaw = Array.isArray(row.tracks) ? row.tracks : [];
  const tracks = tracksRaw
    .filter((t): t is Record<string, unknown> => Boolean(t && typeof t === "object"))
    .map((track) => ({
      id: asString(track.id),
      name: getSponsorTrackName(track),
      display_name: getSponsorTrackDisplayName(track),
      order: asNumber(track.order),
    }))
    .filter((track) => Boolean(track.id));

  return {
    id: conferenceId,
    code: asString(row.conference_code),
    name: asString(row.conference_name) || "Untitled event",
    start_date: asString(row.conference_start_date),
    end_date: asString(row.conference_end_date),
    status: asString(row.conference_status),
    // Shared dinner filtering looks for `event_type === "dinner"`.
    event_type: asString(row.event_type) || asString(row.conference_type),
    timezone: asString(row.conference_timezone) || "UTC",
    tracks,
    sponsorship_id: sponsorshipId,
    sponsorship_level_name:
      asString(row.sponsorship_level_name_resolved) || asString(row.sponsorship_level_name),
    sponsor_company_name: asString(row.sponsor_company_name),
    is_paid_in_full: asOptionalBool(row.is_paid_in_full),
    is_paid:
      typeof row.is_paid === "boolean"
        ? row.is_paid
        : typeof row.is_paid === "string"
          ? row.is_paid.toLowerCase() === "paid"
          : typeof row.payment_status === "string"
            ? row.payment_status.toLowerCase() === "paid"
            : undefined,
    payment_status: asString(row.payment_status),
    ranking_status: asString(row.ranking_status),
    ranking_submission_id:
      asString(row.ranking_submission_id) ||
      asString(row.ranking_submission) ||
      asString((row.ranking_submission as Record<string, unknown> | undefined)?.id),
    ranking_submission_status:
      asString(row.ranking_submission_status) ||
      asString((row.ranking_submission as Record<string, unknown> | undefined)?.status),
    can_submit_ranking: asBool(row.can_submit_ranking),
  };
}

// Calendar icon SVG component (copied from admin EventCard for consistent styling)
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
  }

  return {
    textColor: "#15803D",
    bgColor: "#E3F5EA",
    label: `${daysLeft} days left`,
  };
}

function SponsorEventCard({ event }: { event: SponsorEventDto }) {
  const isDinner = isDinnerEvent(event);
  const typeLabel = isDinner ? "Dinner" : "Event";
  const daysLeft = calculateDaysLeft(event.start_date);
  const labelStyle = getDaysLeftLabelStyle(daysLeft);

  const isPaid =
    event.is_paid_in_full !== undefined
      ? event.is_paid_in_full
      : event.is_paid !== undefined
      ? event.is_paid
      : event.payment_status
        ? event.payment_status.toLowerCase() === "paid"
        : true; // fallback if backend doesn't send payment status

  const isRankingCompleteForCard = isRankingComplete(event);
  const isPaymentRequired = !isPaid;

  return (
    <div className="rounded-xl border-[#EDEEF1] hover:border-primary transition-all duration-300 border-1 bg-white p-4">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-4">
            <div className="min-w-0">
              <span className="inline-flex rounded-full bg-gray-100 px-2 py-0.5 text-xs text-gray-600">
                {typeLabel}
              </span>
              {isPaymentRequired ? (
                <h4 className="h4-general mt-2 text-lg font-semibold text-gray-400">
                  {getSponsorEventTitle(event)}
                </h4>
              ) : (
                <Link href={`/sponsor/events/${event.id}`}>
                  <h4 className="h4-general text-lg font-semibold text-gray-900 hover:text-primary transition-colors mt-2">
                    {getSponsorEventTitle(event)}
                  </h4>
                </Link>
              )}

              <div className="mt-2 text-sm text-gray-500">
                {event.start_date && event.end_date
                  ? formatDateRange(event.start_date, event.end_date)
                  : "Date is not set"}{" "}
              </div>
            </div>

            <div className="flex flex-col items-end text-right gap-1">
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

              {!isPaid ? (
                <div className="flex items-center gap-1.5 justify-end text-xs font-medium text-gray-600">
                  <XIcon />
                  <span
                    className={"text-[14px] font-[450] leading-[160%] text-[#4A4E5A]"}
                    >Payment required</span>
                </div>
              ) : null}

              {event.sponsorship_id && !isDinner ? (
                <div
                  className={`inline-flex max-w-full items-center justify-end gap-1.5 self-end text-xs
                      font-normal text-black`}
                >
                  {isRankingCompleteForCard ? <CheckIconSmall /> : <XIcon />}
                  <span
                    className={"text-[14px] font-[450] leading-[160%] text-[#4A4E5A]"}
                  >
                    {isRankingCompleteForCard ? "Ranking Submitted" : "Ranking is incomplete"}
                  </span>
                </div>
              ) : null}
            </div>
          </div>
        </div>

        <div className="flex w-full min-w-0 flex-col gap-2 sm:min-w-[220px] sm:w-auto sm:flex-shrink-0">
          {isPaymentRequired ? (
            <button
              type="button"
              disabled
              className="flex w-full cursor-not-allowed items-center justify-center gap-2 whitespace-nowrap text-xs sm:text-sm px-3 sm:px-6 py-2 sm:py-3 no-underline text-white"
              style={{
                borderRadius: "100px",
                background: "var(--buttons-disabled, #D8DBDF)",
              }}
            >
              See Delegates
              <ForwardArrowIcon className="text-white" />
            </button>
          ) : (
            <Link
              href={`/sponsor/events/${event.id}`}
              className="btn-secondary flex w-full items-center justify-center gap-2 whitespace-nowrap text-xs sm:text-sm px-3 sm:px-6 py-2 sm:py-3 no-underline text-primary"
            >
              See Delegates
              <ForwardArrowIcon className="text-primary" />
            </Link>
          )}

          {event.sponsorship_id && !isDinner ? (
            isPaymentRequired ? (
              <button
                type="button"
                disabled
                className="flex w-full cursor-not-allowed items-center justify-center gap-2 whitespace-nowrap text-xs sm:text-sm px-3 sm:px-6 py-2 sm:py-3 no-underline text-white"
                style={{
                  borderRadius: "100px",
                  background: "var(--buttons-disabled, #D8DBDF)",
                }}
              >
                {isRankingCompleteForCard ? "View Rankings" : "Rank Delegates"}
                <ForwardArrowIcon className="text-white" />
              </button>
            ) : (
              <Link
                href={`/sponsor/events/${event.id}/rank`}
                className="btn-primary flex w-full items-center justify-center gap-2 whitespace-nowrap text-xs sm:text-sm px-3 sm:px-6 py-2 sm:py-3 no-underline"
              >
                {isRankingCompleteForCard ? "View Rankings" : "Rank Delegates"}
                <ForwardArrowIcon className="text-white" />
              </Link>
            )
          ) : null}
        </div>
      </div>
    </div>
  );
}

function SponsorDashboardContent() {
  const router = useRouter();
  const [tab, setTab] = useState<TabKey>("upcoming");
  const [search, setSearch] = useState("");
  const [events, setEvents] = useState<SponsorEventDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isUserMenuOpen, setIsUserMenuOpen] = useState(false);
  const userMenuRef = useRef<HTMLDivElement | null>(null);

  const filteredEvents = useEventFilters({
    events,
    tab,
    search,
    eventType: "",
    trackId: "",
    sortBy: "date",
  });

  const loadEvents = useCallback(async () => {
    setLoading(true);
    setError(null);

    try {
      const res = await apiFetch("/api/sponsor/events");

      if (res.status === 403 || res.status === 404) {
        router.replace("/admin");
        return;
      }

      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        const detail =
          typeof data === "object" && data && "detail" in data
            ? asString((data as Record<string, unknown>).detail)
            : "";
        throw new Error(detail || "Failed to load sponsor events");
      }

      const data = await res.json().catch(() => []);
      const mapped = readList(data)
        .map(mapSponsorEvent)
        .filter((item): item is SponsorEventDto => Boolean(item));

      // Reconcile ranking status using the rankings endpoint used by the rank page.
      // Some list payloads can lag or omit ranking_status fields.
      const reconciled = await Promise.all(
        mapped.map(async (event) => {
          if (isDinnerEvent(event) || isRankingComplete(event) || !event.sponsorship_id) {
            return event;
          }

          try {
            const rankingRes = await apiFetch(`/api/sponsor/events/${event.id}/rankings`);
            if (!rankingRes.ok) return event;

            const rankingData = (await rankingRes.json().catch(() => null)) as
              | { status?: unknown; id?: unknown; submission_id?: unknown }
              | null;
            if (!rankingData) return event;

            const status = asString(rankingData.status);
            const submissionId = asString(rankingData.id) || asString(rankingData.submission_id);

            if (!status && !submissionId) return event;
            return {
              ...event,
              ranking_status: status || event.ranking_status,
              ranking_submission_status: status || event.ranking_submission_status,
              ranking_submission_id: submissionId || event.ranking_submission_id,
            };
          } catch {
            return event;
          }
        })
      );

      setEvents(reconciled);
    } catch (e: unknown) {
      const message = e instanceof Error ? e.message : "Error loading sponsor events";
      setError(message);
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    loadEvents();
  }, [loadEvents]);

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (!isUserMenuOpen) return;
      const target = event.target as Node;
      if (userMenuRef.current && !userMenuRef.current.contains(target)) {
        setIsUserMenuOpen(false);
      }
    }

    function handleEscape(event: KeyboardEvent) {
      if (event.key === "Escape") setIsUserMenuOpen(false);
    }

    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleEscape);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleEscape);
    };
  }, [isUserMenuOpen]);

  return (
    <div className="min-h-screen bg-white">
      <AdminHeader logoHref="/sponsor" onAvatarClick={() => setIsUserMenuOpen((prev) => !prev)} />
      {isUserMenuOpen && (
        <div className="relative z-30">
          <div className="mx-auto max-w-7xl px-6">
            <div ref={userMenuRef} className="absolute right-6 mt-2 w-44 rounded-xl border border-gray-200 bg-white shadow-lg p-1">
              <button
                type="button"
                className="w-full rounded-lg px-3 py-2 text-left text-sm text-gray-700 hover:bg-gray-50"
                onClick={() => {
                  setIsUserMenuOpen(false);
                  router.push("/sponsor/settings");
                }}
              >
                Settings
              </button>
              <button
                type="button"
                className="w-full rounded-lg px-3 py-2 text-left text-sm text-red-600 hover:bg-red-50"
                onClick={() => {
                  setIsUserMenuOpen(false);
                  setAccessToken(null);
                  router.push("/login");
                }}
              >
                Logout
              </button>
            </div>
          </div>
        </div>
      )}

      <div className="mx-auto max-w-7xl px-6 py-8">
        <h1 className="text-3xl font-semibold text-gray-900">Dashboard</h1>

        <div className="mt-8 flex items-center justify-between gap-4">
          <Tabs tabs={TABS} activeTab={tab} onTabChange={(key) => setTab(key as TabKey)} />

          <div className="w-72">
            <SearchInput
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by event name or code"
            />
          </div>
        </div>

        <div className="mt-6">
          {loading && <div className="text-sm text-gray-500">Loading events…</div>}

          {error && (
            <div className="text-sm text-red-600">
              {error}{" "}
              <button className="underline" onClick={loadEvents}>
                Retry
              </button>
            </div>
          )}

          {!loading && !error && filteredEvents.length === 0 && (
            <div className="text-sm text-gray-500">No events match your search.</div>
          )}

          <div className="mt-4 space-y-3">
            {filteredEvents.map((event) => (
              <SponsorEventCard key={`${event.id}:${event.sponsorship_id}`} event={event} />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

export default function SponsorDashboardClient() {
  return <SponsorDashboardContent />;
}

