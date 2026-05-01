"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { apiFetch } from "@/lib/apiFetch";
import { setAccessToken } from "@/lib/authStore";
import { AdminHeader } from "../../../admin/lib/components/AdminHeader/AdminHeader";
import { WarningTriangleIcon } from "../../../admin/lib/components/Icons/index";
import { EventDataProvider, SponsorEventDetailsDto } from "./EventDataContext";

function asString(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function asNumber(value: unknown): number {
  return typeof value === "number" ? value : 0;
}

function asNullableNumber(value: unknown): number | null {
  return typeof value === "number" ? value : null;
}

function asBool(value: unknown): boolean {
  return typeof value === "boolean" ? value : false;
}

function asStringMap(value: unknown): Record<string, string> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};

  const out: Record<string, string> = {};
  for (const [key, val] of Object.entries(value)) {
    if (typeof val === "string" && val.trim() !== "") {
      out[key] = val;
    }
  }
  return out;
}

function formatFullDate(dateString: string): string {
  const date = new Date(dateString);
  return date.toLocaleDateString("en-US", {
    month: "long",
    day: "numeric",
    year: "numeric",
  });
}

function getSponsorTrackLabel(track: {
  resolved_display_name?: string;
  display_name?: string;
  track_resolved_display_name?: string;
  track_display_name?: string;
  track_name?: string;
  track_id?: string;
}): string {
  return (
    track.resolved_display_name ||
    track.display_name ||
    track.track_resolved_display_name ||
    track.track_display_name ||
    track.track_name ||
    track.track_id ||
    ""
  );
}

function formatSponsorDateAndTracks(event: SponsorEventDetailsDto): string {
  const dateText = `${formatFullDate(event.start_date)} - ${formatFullDate(event.end_date)}`;
  const trackCodes = Array.from(
    new Set(
      (event.sponsorship?.tracks ?? [])
        .map((track) => track.track_name || track.track_id)
        .filter(Boolean)
    )
  );
  const trackLabel = trackCodes.length > 0 ? trackCodes.join(", ") : "PAY29";
  return `${dateText}\u00A0\u00A0|\u00A0\u00A0${trackLabel}`;
}

function formatSponsorEventTitle(event: SponsorEventDetailsDto | null): string {
  if (!event) return "Event";

  const trackLabels = (event.sponsorship?.tracks ?? [])
    .map(getSponsorTrackLabel)
    .filter(Boolean);

  return trackLabels.length > 0 ? trackLabels.join(", ") : event.name || "Event";
}

function isRankingSubmitted(event: SponsorEventDetailsDto): boolean {
  const rs = (event.ranking_status || "").toLowerCase();
  if (rs.includes("submitted") || rs.includes("complete") || rs.includes("confirmed")) {
    return true;
  }
  if (event.sponsorship?.ranking_submission_id) return true;
  return false;
}

function isDinnerEvent(event: SponsorEventDetailsDto | null): boolean {
  return event?.event_type?.toLowerCase() === "dinner";
}

function mapSponsorEventDetails(raw: unknown): SponsorEventDetailsDto | null {
  if (!raw || typeof raw !== "object") return null;
  const row = raw as Record<string, unknown>;
  const sponsorshipRaw =
    row.sponsorship && typeof row.sponsorship === "object"
      ? (row.sponsorship as Record<string, unknown>)
      : null;
  const sponsorCompanyRaw =
    sponsorshipRaw?.sponsor_company && typeof sponsorshipRaw.sponsor_company === "object"
      ? (sponsorshipRaw.sponsor_company as Record<string, unknown>)
      : null;
  const sponsorshipLevelRaw =
    sponsorshipRaw?.sponsorship_level && typeof sponsorshipRaw.sponsorship_level === "object"
      ? (sponsorshipRaw.sponsorship_level as Record<string, unknown>)
      : null;
  const schedulingRaw =
    row.scheduling && typeof row.scheduling === "object"
      ? (row.scheduling as Record<string, unknown>)
      : null;

  const tracks = Array.isArray(sponsorshipRaw?.tracks)
    ? sponsorshipRaw.tracks
        .filter((track): track is Record<string, unknown> => Boolean(track && typeof track === "object"))
        .map((track) => ({
          id: asString(track.id),
          salesforce_id: asString(track.salesforce_id),
          sponsorship_level_name: asString(track.sponsorship_level_name),
          status: asString(track.status),
          display_name: asString(track.display_name),
          resolved_display_name: asString(track.resolved_display_name),
          track_display_name: asString(track.track_display_name),
          track_resolved_display_name: asString(track.track_resolved_display_name),
          track_id: asString(track.track_id),
          track_name: asString(track.track_name),
          track_order: asNumber(track.track_order),
        }))
    : [];

  const delegates = Array.isArray(row.delegates)
    ? row.delegates
        .filter(
          (delegate): delegate is Record<string, unknown> =>
            Boolean(delegate && typeof delegate === "object")
        )
        .map((delegate) => {
          const companyRaw =
            delegate.company && typeof delegate.company === "object"
              ? (delegate.company as Record<string, unknown>)
              : null;
          const trackRaw =
            delegate.track && typeof delegate.track === "object"
              ? (delegate.track as Record<string, unknown>)
              : null;

          return {
            id: asString(delegate.id),
            conference_delegate_id:
              asString(delegate.conference_delegate_id) || asString(delegate.id),
            first_name: asString(delegate.first_name),
            last_name: asString(delegate.last_name),
            email: asString(delegate.email),
            title: asString(delegate.title),
            phone: asString(delegate.phone),
            conference_status: asString(delegate.conference_status),
            headshot_url: asString(delegate.headshot_url) || null,
            company: companyRaw
              ? {
                  id: asString(companyRaw.id),
                  name: asString(companyRaw.name),
                  company_type: asString(companyRaw.company_type),
                }
              : null,
            track: trackRaw
              ? {
                  id: asString(trackRaw.id),
                  name: asString(trackRaw.name),
                  order: asNumber(trackRaw.order),
                }
              : null,
          };
        })
        .filter((delegate) => Boolean(delegate.id))
    : [];

  const faqs = Array.isArray(row.faqs)
    ? row.faqs
        .filter((faq): faq is Record<string, unknown> => Boolean(faq && typeof faq === "object"))
        .map((faq) => ({
          id: asString(faq.id),
          question: asString(faq.question),
          answer: asString(faq.answer),
          order: asNumber(faq.order),
        }))
    : [];

  const marketingMaterials = Array.isArray(row.marketing_materials)
    ? row.marketing_materials
        .filter(
          (material): material is Record<string, unknown> =>
            Boolean(material && typeof material === "object")
        )
        .map((material) => ({
          id: asString(material.id),
          title: asString(material.title),
          material_type: asString(material.material_type),
          url: asString(material.url),
          order: asNumber(material.order),
        }))
    : [];

  const id = asString(row.id);
  if (!id) return null;

  return {
    id,
    salesforce_id: asString(row.salesforce_id),
    name: asString(row.name) || "Event",
    code: asString(row.code),
    event_type: asString(row.event_type) || asString(row.conference_type),
    description: asString(row.description),
    start_date: asString(row.start_date),
    end_date: asString(row.end_date),
    timezone: asString(row.timezone) || "UTC",
    location: asString(row.location),
    status: asString(row.status),
    sponsorship: sponsorshipRaw
      ? {
          id: asString(sponsorshipRaw.id),
          salesforce_id: asString(sponsorshipRaw.salesforce_id),
          status: asString(sponsorshipRaw.status),
          max_meetings_override: asNullableNumber(sponsorshipRaw.max_meetings_override),
          sponsorship_level_name: asString(sponsorshipRaw.sponsorship_level_name),
          sponsorship_level: sponsorshipLevelRaw
            ? {
                id: asString(sponsorshipLevelRaw.id),
                code: asString(sponsorshipLevelRaw.code),
                name: asString(sponsorshipLevelRaw.name),
                priority: asNumber(sponsorshipLevelRaw.priority),
              }
            : null,
          sponsor_company: sponsorCompanyRaw
            ? {
                id: asString(sponsorCompanyRaw.id),
                company_id: asString(sponsorCompanyRaw.company_id),
                company_name: asString(sponsorCompanyRaw.company_name),
              }
            : null,
          tracks,
          ranking_submission_id: asString(sponsorshipRaw.ranking_submission_id) || null,
        }
      : null,
    ranking_status: asString(row.ranking_status),
    can_submit_ranking: asBool(row.can_submit_ranking),
    ranking_deadline_at: asString(row.ranking_deadline_at) || null,
    scheduling: schedulingRaw
      ? {
          meeting_day_start: asString(schedulingRaw.meeting_day_start) || null,
          meeting_day_end: asString(schedulingRaw.meeting_day_end) || null,
          meeting_length_minutes: asNullableNumber(schedulingRaw.meeting_length_minutes),
          timezone: asString(schedulingRaw.timezone) || null,
          two_day_time_option: asString(schedulingRaw.two_day_time_option) || null,
          default_max_meetings_per_sponsor: asNullableNumber(
            schedulingRaw.default_max_meetings_per_sponsor
          ),
          default_max_meetings_per_delegate: asNullableNumber(
            schedulingRaw.default_max_meetings_per_delegate
          ),
          ranking_deadline_at: asString(schedulingRaw.ranking_deadline_at) || null,
        }
      : null,
    delegates,
    faqs,
    marketing_materials: marketingMaterials,
    priority_question_map: asStringMap(row.priority_question_map),
  };
}

export default function SponsorEventShellClient({
  eventId,
  children,
}: {
  eventId: string;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [event, setEvent] = useState<SponsorEventDetailsDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isUserMenuOpen, setIsUserMenuOpen] = useState(false);
  const isRankPage = pathname.endsWith("/rank");
  const isDelegateProfilePage = /\/sponsor\/events\/[^/]+\/delegates\/[^/]+$/.test(pathname);
  const useMinimalEventShell = isRankPage || isDelegateProfilePage;
  const userMenuRef = useRef<HTMLDivElement | null>(null);
  const isDinner = isDinnerEvent(event);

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

  const loadEvent = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch(`/api/sponsor/events/${eventId}`);
      if (res.status === 403 || res.status === 404) {
        router.replace("/sponsor");
        return;
      }
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        const detail =
          typeof data === "object" && data && "detail" in data
            ? asString((data as Record<string, unknown>).detail)
            : "";
        throw new Error(detail || "Failed to load sponsor event");
      }
      const data = await res.json().catch(() => null);
      const mapped = mapSponsorEventDetails(data);
      if (!mapped) throw new Error("Invalid sponsor event payload");
      setEvent(mapped);
    } catch (e: unknown) {
      const message = e instanceof Error ? e.message : "Error loading sponsor event";
      setError(message);
      setEvent(null);
    } finally {
      setLoading(false);
    }
  }, [eventId, router]);

  useEffect(() => {
    loadEvent();
  }, [loadEvent]);

  if (useMinimalEventShell) {
    return (
      <EventDataProvider
        value={{
          eventId,
          event,
          loading,
          error,
          reloadEvent: loadEvent,
        }}
      >
        <div className="min-h-screen bg-white">
          <AdminHeader logoHref="/sponsor" onAvatarClick={() => setIsUserMenuOpen((prev) => !prev)} />
          {isUserMenuOpen && (
            <div className="relative z-30">
              <div className="mx-auto max-w-7xl px-4 sm:px-6">
                <div
                  ref={userMenuRef}
                  className="absolute right-4 sm:right-6 mt-2 w-44 rounded-xl border border-gray-200 bg-white shadow-lg p-1"
                >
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
          <div className="mx-auto max-w-7xl px-4 sm:px-6 py-6 sm:py-8">{children}</div>
        </div>
      </EventDataProvider>
    );
  }
  {console.log(event)}
  return (
    <EventDataProvider
      value={{
        eventId,
        event,
        loading,
        error,
        reloadEvent: loadEvent,
      }}
    >
      <div className="min-h-screen bg-white">
        <AdminHeader logoHref="/sponsor" onAvatarClick={() => setIsUserMenuOpen((prev) => !prev)} />
        {isUserMenuOpen && (
          <div className="relative z-30">
            <div className="mx-auto max-w-7xl px-4 sm:px-6">
              <div ref={userMenuRef} className="absolute right-4 sm:right-6 mt-2 w-44 rounded-xl border border-gray-200 bg-white shadow-lg p-1">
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

        {event &&
          event.sponsorship?.id &&
          !useMinimalEventShell &&
          !isDinner &&
          !isRankingSubmitted(event) && (
            <div
              className="w-full border-b border-red-100 px-4 py-3 sm:px-6"
              style={{ backgroundColor: "#FFE0E0" }}
              role="status"
            >
              <div
                className="mx-auto flex max-w-7xl items-start justify-center gap-2 text-sm"
                style={{ color: "#9F1A1A" }}
              >
                <span className="mt-0.5 inline-flex shrink-0" aria-hidden>
                  <WarningTriangleIcon />
                </span>
                <span className="text-center">
                  Ranking is pending for {event.name}.{" "}
                  <Link
                    href={`/sponsor/events/${eventId}/delegates`}
                    className="font-bold underline decoration-2 underline-offset-2 hover:opacity-90"
                    style={{ color: "#9F1A1A" }}
                  >
                    Click Here to Rank Delegates
                  </Link>
                </span>
              </div>
            </div>
          )}

        <div className="mx-auto max-w-7xl px-4 sm:px-6 py-6 sm:py-8">
          <Link href="/sponsor" className="text-sm text-blue-700 hover:underline">
            ← Back to Dashboard
          </Link>

          <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h1 className="text-2xl sm:text-3xl font-semibold text-gray-900">
                {loading ? "Loading..." : formatSponsorEventTitle(event)}
                
              </h1>
              {event && (
                <div className="mt-2 text-sm text-gray-600">
                  {formatSponsorDateAndTracks(event)}
                </div>
              )}
            </div>

            {event && (
              <div className="flex w-full flex-col gap-2 sm:w-auto sm:min-w-[200px] sm:items-stretch sm:flex-shrink-0">
                <button
                  type="button"
                  className="flex w-full items-center justify-center gap-2 rounded-full border border-[#0D5EBF] bg-white px-4 sm:px-6 py-2 sm:py-3 text-sm font-semibold text-[#0D5EBF] hover:bg-gray-50 whitespace-nowrap transition-colors"
                  onClick={() => {
                    // TODO: Implement NAW report download
                    console.log("NAW report download - sponsor event", eventId);
                  }}
                >
                  NAW Report
                  <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 20 20" fill="none" aria-hidden>
                    <path d="M0.625 12.375C0.970178 12.375 1.25 12.6549 1.25 13L1.25 16.125C1.25 16.8154 1.80964 17.375 2.5 17.375L17.5 17.375C18.1904 17.375 18.75 16.8154 18.75 16.125V13C18.75 12.6549 19.0298 12.375 19.375 12.375C19.7202 12.375 20 12.6549 20 13V16.125C20 17.5057 18.8807 18.625 17.5 18.625L2.5 18.625C1.11929 18.625 0 17.5057 0 16.125L0 13C0 12.6549 0.279822 12.375 0.625 12.375Z" fill="#0D5EBF"/>
                    <path d="M9.55806 14.8169C9.80214 15.061 10.1979 15.061 10.4419 14.8169L14.1919 11.0669C14.436 10.8229 14.436 10.4271 14.1919 10.1831C13.9479 9.93898 13.5521 9.93898 13.3081 10.1831L10.625 12.8661L10.625 1.875C10.625 1.52982 10.3452 1.25 10 1.25C9.65482 1.25 9.375 1.52982 9.375 1.875L9.375 12.8661L6.69194 10.1831C6.44786 9.93898 6.05214 9.93898 5.80806 10.1831C5.56398 10.4271 5.56398 10.8229 5.80806 11.0669L9.55806 14.8169Z" fill="#0D5EBF"/>
                  </svg>
                </button>
                {event.sponsorship?.id && !useMinimalEventShell && !isDinner && (
                  <Link
                    href={`/sponsor/events/${eventId}/rank`}
                    aria-disabled={isRankingSubmitted(event)}
                    tabIndex={isRankingSubmitted(event) ? -1 : undefined}
                    className={`flex w-full items-center justify-center gap-2 whitespace-nowrap rounded-full px-6 py-3 text-sm no-underline sm:text-sm ${
                      isRankingSubmitted(event)
                        ? "bg-gray-light text-gray-500 cursor-not-allowed pointer-events-none"
                        : "btn-primary"
                    }`}
                  >
                    Rank Delegates
                  </Link>
                )}
              </div>
            )}
          </div>

          {!loading && error && (
            <div className="mt-4 text-sm text-red-600">
              {error}{" "}
              <button className="underline" onClick={loadEvent}>
                Retry
              </button>
            </div>
          )}

          <div className="mt-6">{children}</div>
        </div>
      </div>
    </EventDataProvider>
  );
}
