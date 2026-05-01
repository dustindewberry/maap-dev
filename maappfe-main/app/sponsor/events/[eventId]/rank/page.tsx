"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import {
  DndContext,
  DragEndEvent,
  DragOverlay,
  PointerSensor,
  closestCenter,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import {
  SortableContext,
  arrayMove,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { apiFetch } from "@/lib/apiFetch";
import { useSponsorEventData } from "../EventDataContext";
import {
  ListControlsProvider,
  useListControlsContext,
} from "../../../../admin/lib/components/ListControls/ListControlsContext";
import {
  FilterSelect,
  type FilterOption,
} from "../../../../admin/lib/components/FilterSelect/FilterSelect";
import {
  CloseIcon,
  GripIcon,
  XIcon,
} from "../../../../admin/lib/components/Icons";
import { SearchInput } from "../../../../admin/lib/components/SearchInput/SearchInput";
import { normalize, searchInFields } from "../../../../admin/lib/utils/list";
import { stripTrackNumbers } from "../delegates/utils";

const MAX_RANKED_DELEGATES = 15;

type RankingItem = {
  delegate_id: string;
  rank: number;
};

type RankingResponse = {
  status?: string;
  items?: unknown;
  rankings?: unknown;
  results?: unknown;
  submitted_at?: string;
  submittedAt?: string;
  updated_at?: string;
  submitted_by_email?: string;
  submitter_email?: string;
  user_email?: string;
  submitted_by?: string;
  user?: { email?: string; username?: string };
  submission?: Record<string, unknown>;
};

type RankingDelegate = {
  id: string;
  first_name: string;
  last_name: string;
  email: string;
  title: string;
  phone: string;
  is_active: boolean;
  headshot_url?: string | null;
  company: {
    id: string;
    name: string;
    company_type: string;
  };
  conference_delegate_id: string;
  conference_status: string;
  max_meetings_override: number | null;
  track: {
    id: string;
    name: string;
    order: number;
  } | null;
  naw_information?: Array<{
    id: string;
    conference: string;
    source: string;
    payload: Record<string, unknown>;
  }>;
  industries?: string[];
  company_revenue?: string;
  company_size?: string;
  project_description?: string;
  key_dept_objectives?: string;
  project_timeline?: string;
  total_budget?: string;
};

type SponsorDelegateApi = {
  id?: string;
  conference_delegate_id: string;
  delegate_id: string;
  status: string;
  first_name: string;
  last_name: string;
  email: string;
  title: string;
  phone: string;
  headshot_url: string;
  company_id: string;
  company_name: string;
  track_id: string;
  track_name: string;
  naw_information?: Array<{
    id?: string;
    conference?: string;
    source?: string;
    payload?: Record<string, unknown>;
  }>;
  industries?: string[];
  company_revenue?: string;
  company_size?: string;
  project_description?: string;
  key_dept_objectives?: string;
  project_timeline?: string;
  total_budget?: string;
};

function toSponsorDelegateRecord(
  raw: Record<string, unknown>,
): SponsorDelegateApi {
  const companyRaw =
    raw.company && typeof raw.company === "object"
      ? (raw.company as Record<string, unknown>)
      : null;
  const trackRaw =
    raw.track && typeof raw.track === "object"
      ? (raw.track as Record<string, unknown>)
      : null;

  const naw_information = Array.isArray(raw.naw_information)
    ? raw.naw_information
        .filter((item): item is Record<string, unknown> =>
          Boolean(item && typeof item === "object"),
        )
        .map((item) => ({
          id: asString(item.id),
          conference: asString(item.conference),
          source: asString(item.source),
          payload:
            item.payload && typeof item.payload === "object"
              ? (item.payload as Record<string, unknown>)
              : {},
        }))
    : [];

  const industries = Array.isArray(raw.industries)
    ? raw.industries.filter((x): x is string => typeof x === "string")
    : [];

  const payload = (naw_information[0]?.payload ?? {}) as Record<
    string,
    unknown
  >;

  return {
    id: asString(raw.id),
    conference_delegate_id:
      asString(raw.conference_delegate_id) ||
      asString(raw.id) ||
      asString(raw.delegate_id),
    delegate_id:
      asString(raw.delegate_id) ||
      asString(raw.id) ||
      asString(raw.conference_delegate_id),
    status: asString(raw.status) || asString(raw.conference_status),
    first_name: asString(raw.first_name),
    last_name: asString(raw.last_name),
    email: asString(raw.email),
    title: asString(raw.title),
    phone: asString(raw.phone),
    headshot_url: asString(raw.headshot_url),
    company_id: asString(raw.company_id) || asString(companyRaw?.id),
    company_name: asString(raw.company_name) || asString(companyRaw?.name),
    track_id: asString(raw.track_id) || asString(trackRaw?.id),
    track_name: asString(raw.track_name) || asString(trackRaw?.name),
    naw_information,
    industries,
    company_revenue:
      asString(raw.company_revenue) ||
      asString(payload.Company_Revenue__c) ||
      asString(payload.Members_Long__c),
    company_size:
      asString(raw.company_size) ||
      asString(payload.Company_Size__c) ||
      asString(payload.Employees__c),
    project_description:
      asString(raw.project_description) ||
      asString(payload.Project_Description_Long__c),
    key_dept_objectives:
      asString(raw.key_dept_objectives) ||
      asString(payload.Key_Dept_Objectives_Long__c),
    project_timeline:
      asString(raw.project_timeline) ||
      asString(payload.Project_Timeline_Long__c),
    total_budget:
      asString(raw.total_budget) || asString(payload.Delegate_Total_Budget__c),
  };
}

function asString(value: unknown): string {
  return typeof value === "string" ? value : "";
}

const DEFAULT_RANKING_SUBMITTED_BY_EMAIL = "hello@mill-all.com";
const DEFAULT_RANKING_SUBMITTED_DATE_LABEL = "March 31, 2026";

function formatRankingSubmittedDate(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString("en-US", {
    month: "long",
    day: "numeric",
    year: "numeric",
  });
}

function parseRankingSubmissionMeta(data: unknown): {
  email: string | null;
  at: string | null;
} {
  if (!data || typeof data !== "object") return { email: null, at: null };
  const row = data as Record<string, unknown>;
  const at =
    asString(row.submitted_at) ||
    asString(row.submittedAt) ||
    asString(row.updated_at) ||
    null;
  let email =
    asString(row.submitted_by_email) ||
    asString(row.submitter_email) ||
    asString(row.user_email) ||
    "";
  const submittedBy = asString(row.submitted_by);
  if (!email && submittedBy.includes("@")) email = submittedBy;
  const user =
    row.user && typeof row.user === "object"
      ? (row.user as Record<string, unknown>)
      : null;
  if (!email && user) {
    email = asString(user.email) || asString(user.username) || "";
  }
  const submission =
    row.submission && typeof row.submission === "object"
      ? (row.submission as Record<string, unknown>)
      : null;
  if (submission) {
    const nestedAt =
      asString(submission.submitted_at) ||
      asString(submission.submittedAt) ||
      asString(submission.updated_at) ||
      "";
    const nestedEmail =
      asString(submission.submitted_by_email) ||
      asString(submission.submitter_email) ||
      asString(submission.user_email) ||
      "";
    return {
      email: (email || nestedEmail).trim() || null,
      at: (at || nestedAt).trim() || null,
    };
  }
  return {
    email: email.trim() || null,
    at: (at || "").trim() || null,
  };
}

function rankingSubmittedLabel(
  email: string | null,
  atIso: string | null,
): string {
  const e = (email || "").trim() || DEFAULT_RANKING_SUBMITTED_BY_EMAIL;
  const formatted = atIso ? formatRankingSubmittedDate(atIso) : "";
  const dateLabel = formatted || DEFAULT_RANKING_SUBMITTED_DATE_LABEL;
  return `Ranking submitted by ${e} on ${dateLabel}`;
}

function RankingSubmittedCheckIcon({ className }: { className?: string }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width={16}
      height={16}
      viewBox="0 0 16 16"
      fill="none"
      className={className}
      aria-hidden
    >
      <path
        d="M8.96963 4.96967C9.26253 4.67678 9.7374 4.67678 10.0303 4.96967C10.3196 5.25897 10.3231 5.72582 10.0409 6.01947L6.04873 11.0097C6.04297 11.0169 6.03682 11.0238 6.03029 11.0303C5.7374 11.3232 5.26253 11.3232 4.96963 11.0303L2.32319 8.38388C2.03029 8.09099 2.03029 7.61612 2.32319 7.32322C2.61608 7.03033 3.09095 7.03033 3.38385 7.32322L5.47737 9.41674L8.94974 4.9921C8.95592 4.98424 8.96256 4.97674 8.96963 4.96967Z"
        fill="#7F5E00"
      />
      <path
        d="M8.04921 10.1099L8.96963 11.0303C9.26253 11.3232 9.7374 11.3232 10.0303 11.0303C10.0368 11.0238 10.043 11.0169 10.0487 11.0097L14.0409 6.01947C14.3231 5.72582 14.3196 5.25897 14.0303 4.96967C13.7374 4.67678 13.2625 4.67678 12.9696 4.96967C12.9626 4.97674 12.9559 4.98424 12.9497 4.9921L9.47737 9.41674L8.99202 8.9314L8.04921 10.1099Z"
        fill="#7F5E00"
      />
    </svg>
  );
}

function asNumber(value: unknown): number {
  return typeof value === "number" ? value : Number(value) || 0;
}

function normalizeId(value: string): string {
  return value.trim().toLowerCase();
}

/** Same delegate may appear under delegate id vs conference_delegate_id (case mismatch breaks ===). */
function delegateIdentityKeyFromDelegate(d: RankingDelegate): string {
  return normalizeId(d.id || d.conference_delegate_id);
}

function delegateIdentityKeyFromRankedId(
  id: string,
  delegatesMap: Map<string, RankingDelegate>,
): string {
  const d = delegatesMap.get(normalizeId(id));
  return d ? delegateIdentityKeyFromDelegate(d) : normalizeId(id);
}

function dedupeAndClampRankedIds(
  ids: string[],
  delegatesMap: Map<string, RankingDelegate>,
  max: number,
): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of ids) {
    const d = delegatesMap.get(normalizeId(raw));
    const key = delegateIdentityKeyFromRankedId(raw, delegatesMap);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(d ? d.id || d.conference_delegate_id || raw : raw);
    if (out.length >= max) break;
  }
  return out;
}

function rankedListContainsId(
  rankedIds: string[],
  candidateId: string,
  delegatesMap: Map<string, RankingDelegate>,
): boolean {
  const key = delegateIdentityKeyFromRankedId(candidateId, delegatesMap);
  return rankedIds.some(
    (x) => delegateIdentityKeyFromRankedId(x, delegatesMap) === key,
  );
}

function indexOfRankedIdInList(
  rankedIds: string[],
  candidateId: string,
  delegatesMap: Map<string, RankingDelegate>,
): number {
  const key = delegateIdentityKeyFromRankedId(candidateId, delegatesMap);
  return rankedIds.findIndex(
    (x) => delegateIdentityKeyFromRankedId(x, delegatesMap) === key,
  );
}

function fullName(d: RankingDelegate): string {
  return `${d.first_name ?? ""} ${d.last_name ?? ""}`.trim();
}

function initialsFromDelegate(d: RankingDelegate): string {
  const a = (d.first_name || "").trim()[0] || "";
  const b = (d.last_name || "").trim()[0] || "";
  return (a + b).toUpperCase() || "—";
}

function getDelegateData(delegate: RankingDelegate) {
  const d = delegate as RankingDelegate & {
    company_revenue?: string;
    company_size?: string;
    reports_count?: string;
    industries?: string[];
    naw_information?: Array<{ payload?: Record<string, unknown> }>;
    project_description?: string;
    key_dept_objectives?: string;
    project_timeline?: string;
    total_budget?: string;
  };
  const payload = (d.naw_information?.[0]?.payload ?? {}) as Record<
    string,
    unknown
  >;
  const asText = (v: unknown) => (v == null ? "" : String(v));

  return {
    companyRevenue:
      d.company_revenue ||
      asText(payload.Members_Long__c) ||
      asText(payload.Company_Revenue__c) ||
      undefined,
    companySize:
      d.company_size ||
      asText(payload.Company_Size__c) ||
      asText(payload.Employees__c) ||
      undefined,
    reportsCount:
      d.reports_count || asText(payload.Reports_Long__c) || undefined,
    totalBudget:
      d.total_budget || asText(payload.Delegate_Total_Budget__c) || undefined,
    timeline:
      d.project_timeline ||
      asText(payload.Project_Timeline_Long__c) ||
      undefined,
    projectDescription:
      d.project_description ||
      asText(payload.Project_Description_Long__c) ||
      undefined,
    keyDeptObjectives:
      d.key_dept_objectives ||
      asText(payload.Key_Dept_Objectives_Long__c) ||
      undefined,
    industries: d.industries && d.industries.length > 0 ? d.industries : [],
  };
}

function filterDelegates(
  delegates: RankingDelegate[],
  search: string,
  trackFilter: string,
  rankedDelegates: RankingDelegate[],
) {
  return delegates.filter((d) => {
    if (
      rankedDelegates.some(
        (rd) =>
          delegateIdentityKeyFromDelegate(rd) ===
          delegateIdentityKeyFromDelegate(d),
      )
    ) {
      return false;
    }

    if (
      !searchInFields(search, [
        fullName(d),
        d.email,
        d.title,
        d.company?.name,
        d.track?.name,
        d.conference_status,
      ])
    ) {
      return false;
    }

    if (trackFilter && (!d.track || d.track.id !== trackFilter)) return false;

    return true;
  });
}

function useRankingFilters(delegates: RankingDelegate[]) {
  const trackOptions = useMemo<FilterOption[]>(() => {
    const tracks = new Map<string, string>();
    delegates.forEach((d) => {
      if (d.track?.id) tracks.set(d.track.id, d.track.name);
    });
    return Array.from(tracks.entries())
      .sort((a, b) => a[1].localeCompare(b[1]))
      .map(([value, label]) => ({ value, label }));
  }, [delegates]);

  return { trackOptions };
}

function toRankDelegate(raw: {
  id: string;
  conference_delegate_id: string;
  first_name: string;
  last_name: string;
  email: string;
  title: string;
  phone: string;
  conference_status: string;
  headshot_url?: string | null;
  company: { id: string; name: string; company_type: string } | null;
  track: { id: string; name: string; order: number } | null;
  naw_information?: Array<{
    id?: string;
    conference?: string;
    source?: string;
    payload?: Record<string, unknown>;
  }>;
  industries?: string[];
  company_revenue?: string;
  company_size?: string;
  project_description?: string;
  key_dept_objectives?: string;
  project_timeline?: string;
  total_budget?: string;
}): RankingDelegate {
  return {
    id: raw.id,
    first_name: raw.first_name,
    last_name: raw.last_name,
    email: raw.email,
    title: raw.title,
    phone: raw.phone,
    is_active: true,
    headshot_url: raw.headshot_url ?? null,
    company: raw.company ?? { id: "", name: "", company_type: "" },
    conference_delegate_id: raw.conference_delegate_id,
    conference_status: raw.conference_status,
    max_meetings_override: null,
    track: raw.track,
    naw_information: Array.isArray(raw.naw_information)
      ? raw.naw_information.map((item) => ({
          id: asString(item?.id),
          conference: asString(item?.conference),
          source: asString(item?.source),
          payload:
            item?.payload && typeof item.payload === "object"
              ? item.payload
              : {},
        }))
      : [],
    industries: Array.isArray(raw.industries) ? raw.industries : [],
    company_revenue: raw.company_revenue,
    company_size: raw.company_size,
    project_description: raw.project_description,
    key_dept_objectives: raw.key_dept_objectives,
    project_timeline: raw.project_timeline,
    total_budget: raw.total_budget,
  };
}

function parseRankingItems(data: unknown): RankingItem[] {
  if (!data || typeof data !== "object") return [];
  const row = data as RankingResponse;
  const container =
    (Array.isArray(row.items) ? row.items : null) ??
    (Array.isArray(row.rankings) ? row.rankings : null) ??
    (Array.isArray(row.results) ? row.results : null) ??
    [];

  return container
    .filter((item): item is Record<string, unknown> =>
      Boolean(item && typeof item === "object"),
    )
    .map((item) => ({
      delegate_id:
        asString(item.delegate_id) ||
        asString(item.conference_delegate_id) ||
        asString(item.delegate),
      rank: asNumber(item.rank || item.position),
    }))
    .filter((x) => Boolean(x.delegate_id))
    .sort((a, b) => a.rank - b.rank);
}

function Avatar({ delegate }: { delegate: RankingDelegate }) {
  const url = delegate.headshot_url || "";
  const [imgOk, setImgOk] = useState(Boolean(url));

  return (
    <div className="h-12 w-12 overflow-hidden rounded-[4px] bg-gray-100 flex items-center justify-center ring-1 ring-gray-200">
      {url && imgOk ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={url}
          alt={fullName(delegate) || "Delegate"}
          className="h-full w-full object-cover"
          onError={() => setImgOk(false)}
        />
      ) : (
        <span className="text-xs font-semibold text-gray-700">
          {initialsFromDelegate(delegate)}
        </span>
      )}
    </div>
  );
}

function PositionBadge({ position }: { position: number }) {
  return (
    <div
      className="flex-shrink-0 flex items-center justify-center"
      style={{
        width: "50px",
        height: "50px",
        borderRadius: "100px",
        border: "1px solid #EDF4FF",
        background: "#0D5EBF",
        color: "#F7F8F8",
        fontSize: "14px",
        fontWeight: 450,
        lineHeight: "150%",
      }}
    >
      {position}
    </div>
  );
}

function AvailableDelegateCard({
  delegate,
  onAddToRanking,
  onViewProfile,
  rankNumber,
  showDragHandle = true,
  showAddButton = true,
}: {
  delegate: RankingDelegate;
  onAddToRanking: () => void;
  onViewProfile: () => void;
  rankNumber?: number;
  showDragHandle?: boolean;
  showAddButton?: boolean;
}) {
  const [expanded, setExpanded] = useState(false);
  const delegateData = getDelegateData(delegate);
  const displayTrack = stripTrackNumbers(delegate.track?.name);
  const hasLongFormDetails =
    Boolean(delegateData.projectDescription) ||
    Boolean(delegateData.keyDeptObjectives);
  const hasBadgeLabels =
    Boolean(delegateData.companyRevenue) ||
    Boolean(delegateData.companySize) ||
    Boolean(delegateData.reportsCount) ||
    Boolean(delegateData.totalBudget) ||
    Boolean(delegateData.timeline);

  return (
    <div className="rounded-xl border border-[#C9DAF5] bg-white py-3 px-4 flex flex-col gap-3 min-[1120px]:flex-row min-[1120px]:items-center min-[1120px]:justify-between">
      <div className="flex items-start min-[1120px]:items-center gap-3 min-[1120px]:gap-4 min-w-0 flex-1">
        {showDragHandle ? (
          <div className="flex-shrink-0 text-gray-400">
            <GripIcon />
          </div>
        ) : null}
        {typeof rankNumber === "number" ? (
          <PositionBadge position={rankNumber} />
        ) : null}
        <Avatar delegate={delegate} />
        <div className="min-w-0 flex-1">
          <div className="truncate font-semibold text-sm min-[1120px]:text-base text-gray-900">
            {fullName(delegate) || "—"}
          </div>
          <div className="mt-1 text-xs min-[1120px]:text-sm text-gray-600 max-w-[450px] break-words">
            {" "}
            {delegate.company?.name || "—"}
            {delegate.title ? ", " : ""}
            <span className="font-semibold">{delegate.title || ""}</span>
            {displayTrack ? "\u00A0\u00A0|\u00A0\u00A0" : ""}
            {displayTrack}
          </div>
          {hasLongFormDetails ? (
            <>
              <div
                className={`overflow-hidden transition-all duration-300 ease-in-out ${
                  expanded ? "max-h-80 opacity-100 mt-2" : "max-h-0 opacity-0"
                }`}
              >
                <div className="space-y-2 text-xs min-[1120px]:text-sm text-gray-700">
                  {delegateData.projectDescription ? (
                    <div>
                      <span className="font-semibold">
                        Project Description:{" "}
                      </span>
                      {delegateData.projectDescription}
                    </div>
                  ) : null}
                  {delegateData.keyDeptObjectives ? (
                    <div>
                      <span className="font-semibold">
                        Key Dept Objectives:{" "}
                      </span>
                      {delegateData.keyDeptObjectives}
                    </div>
                  ) : null}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setExpanded((prev) => !prev)}
                className="mt-2 inline-flex items-center gap-1 text-sm font-normal text-[#0D5EBF] hover:underline"
              >
                {expanded ? "Hide" : "Read More"}
                <svg
                  width="7"
                  height="11"
                  viewBox="0 0 7 11"
                  fill="none"
                  xmlns="http://www.w3.org/2000/svg"
                  className={`transition-transform duration-200 ${expanded ? "rotate-180" : ""}`}
                  aria-hidden
                >
                  <path
                    d="M3.85355 10.8536C3.65829 11.0488 3.34171 11.0488 3.14645 10.8536L0.146447 7.85355C-0.0488154 7.65829 -0.0488154 7.34171 0.146447 7.14645C0.341709 6.95118 0.658292 6.95118 0.853554 7.14645L3 9.29289L3 0.5C3 0.223858 3.22386 -3.30121e-07 3.5 -3.0598e-07C3.77614 -2.81839e-07 4 0.223858 4 0.5L4 9.29289L6.14645 7.14645C6.34171 6.95118 6.65829 6.95118 6.85355 7.14645C7.04882 7.34171 7.04882 7.65829 6.85355 7.85355L3.85355 10.8536Z"
                    fill="#00429D"
                  />
                </svg>
              </button>
            </>
          ) : null}
        </div>
      </div>

      <div className="flex w-full min-w-0 flex-col gap-2 min-[1120px]:w-auto min-[1120px]:flex-shrink-0 min-[1120px]:flex-row min-[1120px]:items-center min-[1120px]:justify-end">
        {hasBadgeLabels ? (
          <div className="flex min-w-0 max-w-full flex-wrap items-center justify-start gap-1.5 min-[1120px]:max-w-[280px] min-[1120px]:justify-end">
            {delegateData.companyRevenue ? (
              <span className="inline-flex items-center gap-1 badge-green-small">
                {delegateData.companyRevenue}
              </span>
            ) : null}
            {delegateData.companySize ? (
              <span className="inline-flex items-center gap-1 badge-green-small">
                {delegateData.companySize}
              </span>
            ) : null}
            {delegateData.reportsCount ? (
              <span className="inline-flex items-center gap-1 badge-green-small">
                {delegateData.reportsCount}
              </span>
            ) : null}
            {delegateData.totalBudget ? (
              <span className="inline-flex items-center gap-1 badge-green-small">
                {delegateData.totalBudget}
              </span>
            ) : null}
            {delegateData.timeline ? (
              <span className="inline-flex items-center gap-1 badge-green-small">
                {delegateData.timeline.length > 20
                  ? `${delegateData.timeline.slice(0, 20)}..`
                  : delegateData.timeline}
              </span>
            ) : null}
          </div>
        ) : null}
        <div className="flex items-center gap-2 flex-shrink-0">
          <button
            type="button"
            onClick={onViewProfile}
            className="inline-flex h-10 items-center justify-center rounded-full border border-[#0D5EBF] bg-white px-4 text-xs min-[1120px]:text-sm font-medium text-[#0D5EBF] hover:bg-[#EEF5FF] transition-colors whitespace-nowrap"
          >
            Delegate profile
          </button>
          {showAddButton ? (
            <button
              type="button"
              className="inline-flex h-10 w-10 items-center justify-center rounded-full bg-[#0D5EBF] hover:bg-[#0A4F9F] transition-colors"
              onClick={onAddToRanking}
              aria-label="Add to ranking"
              title="Add to ranking"
            >
              <svg
                width="14"
                height="9"
                viewBox="0 0 14 9"
                fill="none"
                xmlns="http://www.w3.org/2000/svg"
                aria-hidden
              >
                <path
                  fillRule="evenodd"
                  clipRule="evenodd"
                  d="M0 4.5C0 4.22386 0.223858 4 0.5 4L12.2929 4L9.14645 0.853554C8.95118 0.658292 8.95118 0.341708 9.14645 0.146446C9.34171 -0.0488167 9.65829 -0.0488167 9.85355 0.146446L13.8536 4.14645C14.0488 4.34171 14.0488 4.65829 13.8536 4.85355L9.85355 8.85355C9.65829 9.04882 9.34171 9.04882 9.14645 8.85355C8.95118 8.65829 8.95118 8.34171 9.14645 8.14645L12.2929 5L0.5 5C0.223858 5 0 4.77614 0 4.5Z"
                  fill="white"
                />
              </svg>
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );
}

function RankingFilters({
  search,
  onSearchChange,
  trackFilter,
  onTrackChange,
  trackOptions,
}: {
  search: string;
  onSearchChange: (value: string) => void;
  trackFilter: string;
  onTrackChange: (value: string) => void;
  trackOptions: FilterOption[];
}) {
  return (
    <div className="flex flex-col min-[1120px]:flex-row gap-3 min-[1120px]:gap-4 mb-6">
      <div className="w-full min-[1120px]:flex-1">
        <SearchInput
          value={search}
          onChange={(e) => onSearchChange(e.target.value)}
          placeholder="Search delegates"
        />
      </div>
      <div className="flex gap-3 flex-wrap min-[1120px]:flex-nowrap min-[1120px]:flex-shrink-0">
        <FilterSelect
          label="Filter by:"
          options={trackOptions}
          value={trackFilter}
          onChange={(e) => onTrackChange(e.target.value)}
          placeholder="All Tracks"
          style={{ width: "140px" }}
        />
      </div>
    </div>
  );
}

function OverlayCard({ delegate }: { delegate: RankingDelegate }) {
  return (
    <div className="w-full max-w-[600px] opacity-95 rotate-2 scale-105">
      <div className="rounded-xl border-2 border-[#0D5EBF] bg-white py-3 px-4 shadow-2xl">
        <div className="flex items-center gap-3">
          <div className="flex-shrink-0 text-gray-400">
            <GripIcon />
          </div>
          <Avatar delegate={delegate} />
          <div className="min-w-0 flex-1">
            <div className="font-semibold text-sm text-gray-900 truncate">
              {fullName(delegate) || "—"}
            </div>
            <div className="text-xs text-gray-600 truncate">
              {delegate.company?.name || "—"}
              {delegate.title ? ", " : ""}
              <span className="font-semibold">{delegate.title || ""}</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function DroppableContainer({
  id,
  children,
  className = "",
}: {
  id: string;
  children: React.ReactNode;
  className?: string;
}) {
  const { setNodeRef, isOver } = useDroppable({ id });

  return (
    <div
      ref={setNodeRef}
      className={`${className} ${isOver ? "ring-2 ring-[#0D5EBF] ring-offset-2 rounded-xl bg-[#EEF5FF]" : ""}`}
    >
      {children}
    </div>
  );
}

function DraggableDelegateCard({
  id,
  delegate,
  onAddToRanking,
  onViewProfile,
  showAddButton = true,
}: {
  id: string;
  delegate: RankingDelegate;
  onAddToRanking: () => void;
  onViewProfile: () => void;
  showAddButton?: boolean;
}) {
  const { attributes, listeners, setNodeRef, transform, isDragging } =
    useDraggable({ id });

  return (
    <div
      ref={setNodeRef}
      style={{
        transform: CSS.Translate.toString(transform),
        opacity: isDragging ? 0 : 1,
        cursor: isDragging ? "grabbing" : "grab",
      }}
      {...attributes}
      {...listeners}
    >
      <AvailableDelegateCard
        delegate={delegate}
        onAddToRanking={onAddToRanking}
        onViewProfile={onViewProfile}
        showAddButton={showAddButton}
      />
    </div>
  );
}

function SortableRankedItem({
  id,
  delegate,
  index,
  onRemove,
}: {
  id: string;
  delegate: RankingDelegate;
  index: number;
  onRemove: () => void;
}) {
  const displayTrack = stripTrackNumbers(delegate.track?.name);
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id });

  return (
    <div
      ref={setNodeRef}
      style={{
        transform: CSS.Transform.toString(transform),
        transition,
        opacity: isDragging ? 0 : 1,
        gap: "8px",
      }}
      className="bg-white rounded-lg border border-[#E5E7EB] p-3 flex items-center"
    >
      <div
        className="flex-shrink-0 cursor-grab active:cursor-grabbing"
        {...attributes}
        {...listeners}
      >
        <GripIcon />
      </div>
      <PositionBadge position={index + 1} />
      <Avatar delegate={delegate} />
      <div className="min-w-0 flex-1">
        <div className="break-words font-semibold text-sm text-gray-900">
          {fullName(delegate) || "—"}
        </div>
        <div className="break-words text-xs text-gray-600">
          {delegate.company?.name || "—"}
          {delegate.title ? ", " : ""}
          {delegate.title || ""}
          {displayTrack ? "\u00A0\u00A0|\u00A0\u00A0" : ""}
          {displayTrack}
        </div>
      </div>
      <button
        onClick={onRemove}
        className="flex-shrink-0 p-1 hover:bg-gray-100 rounded"
        aria-label="Remove from ranking"
      >
        <CloseIcon />
      </button>
    </div>
  );
}

function RankingSidebar({
  rankedDelegates,
  totalDelegates,
  rankedIds,
  saving,
  isDirty,
  onSaveDraft,
  onSubmit,
  onRemove,
}: {
  rankedDelegates: RankingDelegate[];
  totalDelegates: number;
  rankedIds: string[];
  saving: boolean;
  isDirty: boolean;
  onSaveDraft: () => void;
  onSubmit: () => void;
  onRemove: (delegateId: string) => void;
}) {
  return (
    <div className="w-full min-[1120px]:w-4/12 bg-[#F7F8F8] rounded-xl p-6 flex flex-col min-[1120px]:sticky min-[1120px]:top-6 min-[1120px]:max-h-[calc(100vh-8rem)] min-[1120px]:overflow-hidden">
      <div className="flex items-center justify-between mb-4">
        <h2 className="text-lg font-semibold text-gray-900">Ranking List</h2>
        <span
          className="px-[10px] py-1 rounded-[4px] text-sm font-medium"
          style={{ background: "#E3F5EA", color: "#15803D" }}
        >
          {rankedDelegates.length}/
          {Math.min(totalDelegates, MAX_RANKED_DELEGATES)}
        </span>
      </div>

      <DroppableContainer id="ranked" className="flex-1 min-h-0 mb-4">
        <div className="h-full min-h-[260px] overflow-y-auto pr-1">
          {rankedDelegates.length > 0 ? (
            <SortableContext
              items={rankedIds}
              strategy={verticalListSortingStrategy}
            >
              <div className="flex flex-col gap-3">
                {rankedDelegates.map((delegate, idx) => {
                  const rowId = rankedIds[idx] ?? delegate.id;
                  return (
                    <SortableRankedItem
                      key={rowId}
                      id={rowId}
                      delegate={delegate}
                      index={idx}
                      onRemove={() => onRemove(rowId)}
                    />
                  );
                })}
              </div>
            </SortableContext>
          ) : (
            <div className="text-sm text-gray-500 text-center py-8">
              Drop delegates here
            </div>
          )}
        </div>
      </DroppableContainer>

      <div className="mt-auto flex items-center gap-2">
        <button
          onClick={onSaveDraft}
          className="btn-secondary w-1/2"
          style={{ padding: "12px" }}
          disabled={saving || !isDirty}
        >
          {saving ? "Saving..." : "Save Draft"}
        </button>
        <button
          onClick={onSubmit}
          className="btn-primary w-1/2"
          style={{ padding: "12px" }}
          disabled={saving || !isDirty || rankedIds.length === 0}
        >
          {saving ? "Submitting..." : "Submit Ranking"}
        </button>
      </div>
    </div>
  );
}

function SponsorRankingContent() {
  const router = useRouter();
  const { event, eventId, loading, error } = useSponsorEventData();
  const { search, setSearch, filters, setFilterValue } =
    useListControlsContext();

  const [delegates, setDelegates] = useState<RankingDelegate[]>([]);
  const [delegatesLoading, setDelegatesLoading] = useState(true);
  const [delegatesError, setDelegatesError] = useState<string | null>(null);
  const [rankedIds, setRankedIds] = useState<string[]>([]);
  const [initialRankedIds, setInitialRankedIds] = useState<string[]>([]);
  const [submissionStatus, setSubmissionStatus] = useState<string | null>(null);
  const [rankingSubmittedByEmail, setRankingSubmittedByEmail] = useState<
    string | null
  >(null);
  const [rankingSubmittedAtIso, setRankingSubmittedAtIso] = useState<
    string | null
  >(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [activeDragId, setActiveDragId] = useState<string | null>(null);
  const [draftSavedModalOpen, setDraftSavedModalOpen] = useState(false);
  const [submitConfirmModalOpen, setSubmitConfirmModalOpen] = useState(false);
  const [submittedSuccessModalOpen, setSubmittedSuccessModalOpen] =
    useState(false);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
  );

  const delegatesMap = useMemo(() => {
    const map = new Map<string, RankingDelegate>();
    delegates.forEach((d) => {
      if (d.id) map.set(normalizeId(d.id), d);
      if (d.conference_delegate_id)
        map.set(normalizeId(d.conference_delegate_id), d);
    });
    return map;
  }, [delegates]);

  const rankedDelegates = useMemo(
    () =>
      rankedIds
        .map((id) => delegatesMap.get(normalizeId(id)))
        .filter(Boolean) as RankingDelegate[],
    [delegatesMap, rankedIds],
  );

  const trackFilter = filters.track || "";

  const { trackOptions } = useRankingFilters(delegates);

  const filtered = useMemo(
    () => filterDelegates(delegates, search, trackFilter, rankedDelegates),
    [delegates, search, trackFilter, rankedDelegates],
  );

  const isDirty = useMemo(() => {
    if (rankedIds.length !== initialRankedIds.length) return true;
    for (let i = 0; i < rankedIds.length; i += 1) {
      if (rankedIds[i] !== initialRankedIds[i]) return true;
    }
    return false;
  }, [initialRankedIds, rankedIds]);

  useEffect(() => {
    const loadDelegates = async () => {
      if (!eventId) return;
      setDelegatesLoading(true);
      setDelegatesError(null);
      try {
        const res = await apiFetch(`/api/sponsor/events/${eventId}/delegates`);
        if (!res.ok) {
          const data = await res.json().catch(() => ({}));
          throw new Error(
            asString((data as Record<string, unknown>).detail) ||
              "Failed to load delegates",
          );
        }

        const data = await res.json().catch(() => []);
        const rows: unknown[] = Array.isArray(data)
          ? data
          : (data?.results ?? []);
        const list: SponsorDelegateApi[] = rows
          .filter((row): row is Record<string, unknown> =>
            Boolean(row && typeof row === "object"),
          )
          .map(toSponsorDelegateRecord);
        setDelegates(
          list.map((d) =>
            toRankDelegate({
              id: d.delegate_id || d.id || d.conference_delegate_id,
              conference_delegate_id:
                d.conference_delegate_id || d.id || d.delegate_id,
              first_name: d.first_name || "",
              last_name: d.last_name || "",
              email: d.email || "",
              title: d.title || "",
              phone: d.phone || "",
              conference_status: d.status || "",
              headshot_url: d.headshot_url || null,
              company: d.company_id
                ? {
                    id: d.company_id,
                    name: d.company_name || "",
                    company_type: "",
                  }
                : null,
              track: d.track_id
                ? { id: d.track_id, name: d.track_name || "", order: 0 }
                : null,
              naw_information: d.naw_information,
              industries: d.industries,
              company_revenue: d.company_revenue,
              company_size: d.company_size,
              project_description: d.project_description,
              key_dept_objectives: d.key_dept_objectives,
              project_timeline: d.project_timeline,
              total_budget: d.total_budget,
            }),
          ),
        );
      } catch (e: unknown) {
        setDelegates([]);
        setDelegatesError(
          e instanceof Error ? e.message : "Error loading delegates",
        );
      } finally {
        setDelegatesLoading(false);
      }
    };

    loadDelegates();
  }, [eventId]);

  useEffect(() => {
    const loadRankings = async () => {
      if (!eventId) return;
      try {
        const res = await apiFetch(`/api/sponsor/events/${eventId}/rankings`);
        if (!res.ok) return;
        const data = (await res
          .json()
          .catch(() => null)) as RankingResponse | null;
        if (!data) return;

        const meta = parseRankingSubmissionMeta(data);
        setRankingSubmittedByEmail(meta.email);
        setRankingSubmittedAtIso(meta.at);

        const nextRankedIds = dedupeAndClampRankedIds(
          parseRankingItems(data)
            .map((item) => item.delegate_id)
            .filter((id) => delegatesMap.has(normalizeId(id))),
          delegatesMap,
          MAX_RANKED_DELEGATES,
        );

        setRankedIds(nextRankedIds);
        setInitialRankedIds(nextRankedIds);
        setSubmissionStatus(asString(data.status) || null);
      } catch {
        // Keep empty ranking state on load failure.
      }
    };

    loadRankings();
  }, [delegatesMap, eventId]);

  useEffect(() => {
    if (delegates.length === 0) return;
    setRankedIds((prev) => {
      const next = dedupeAndClampRankedIds(
        prev,
        delegatesMap,
        MAX_RANKED_DELEGATES,
      );
      return next.length === prev.length && next.every((v, i) => v === prev[i])
        ? prev
        : next;
    });
  }, [delegates.length, delegatesMap]);

  function onDragEnd(ev: DragEndEvent) {
    const { active, over } = ev;
    setActiveDragId(null);
    if (!over) return;

    const activeId = String(active.id);
    const overId = String(over.id);

    setRankedIds((prev) => {
      const activeInRanked = rankedListContainsId(prev, activeId, delegatesMap);
      const overInRanked = rankedListContainsId(prev, overId, delegatesMap);

      if (activeInRanked && overInRanked) {
        const oldIndex = indexOfRankedIdInList(prev, activeId, delegatesMap);
        const newIndex = indexOfRankedIdInList(prev, overId, delegatesMap);
        if (oldIndex === -1 || newIndex === -1 || oldIndex === newIndex)
          return prev;
        return dedupeAndClampRankedIds(
          arrayMove(prev, oldIndex, newIndex),
          delegatesMap,
          MAX_RANKED_DELEGATES,
        );
      }

      if (!activeInRanked && (overId === "ranked" || overInRanked)) {
        if (
          rankedListContainsId(prev, activeId, delegatesMap) ||
          prev.length >= MAX_RANKED_DELEGATES
        ) {
          return prev;
        }

        const d = delegatesMap.get(normalizeId(activeId));
        const canonical = d
          ? d.id || d.conference_delegate_id || activeId
          : activeId;

        if (overInRanked) {
          const overIndex = indexOfRankedIdInList(prev, overId, delegatesMap);
          if (overIndex >= 0) {
            const next = [...prev];
            next.splice(overIndex, 0, canonical);
            return dedupeAndClampRankedIds(
              next,
              delegatesMap,
              MAX_RANKED_DELEGATES,
            );
          }
        }

        return dedupeAndClampRankedIds(
          [...prev, canonical],
          delegatesMap,
          MAX_RANKED_DELEGATES,
        );
      }

      if (activeInRanked && overId === "available") {
        const dropKey = delegateIdentityKeyFromRankedId(activeId, delegatesMap);
        return prev.filter(
          (id) => delegateIdentityKeyFromRankedId(id, delegatesMap) !== dropKey,
        );
      }

      return prev;
    });
  }

  async function handleSubmitRanking(status: "submitted" | "draft") {
    setSaving(true);
    setSubmitError(null);
    try {
      const payload = {
        status,
        items: rankedIds
          .slice(0, MAX_RANKED_DELEGATES)
          .map((delegateId, idx) => {
            const delegate = delegatesMap.get(normalizeId(delegateId));
            return {
              delegate_id: delegate?.id || delegateId,
              conference_delegate_id:
                delegate?.conference_delegate_id || delegateId,
              rank: idx + 1,
            };
          }),
      };

      const ENABLE_RANKING_SUBMIT_API = false;
      let body: Record<string, unknown> | null = null;
      if (ENABLE_RANKING_SUBMIT_API) {
        const res = await apiFetch(`/api/sponsor/events/${eventId}/rankings`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });

        if (!res.ok) {
          const data = await res.json().catch(() => ({}));
          throw new Error(
            asString((data as Record<string, unknown>).detail) ||
              (status === "draft"
                ? "Failed to save draft ranking"
                : "Failed to submit ranking"),
          );
        }

        body = (await res.json().catch(() => null)) as Record<
          string,
          unknown
        > | null;
      } else {
        body = {
          submitted_at: new Date().toISOString(),
          submitted_by_email: DEFAULT_RANKING_SUBMITTED_BY_EMAIL,
        };
      }

      const meta = parseRankingSubmissionMeta(body);
      setRankingSubmittedByEmail(meta.email);
      setRankingSubmittedAtIso(meta.at || new Date().toISOString());

      setInitialRankedIds(rankedIds);
      setSubmissionStatus(status);
      if (status === "draft") {
        setDraftSavedModalOpen(true);
      } else {
        setSubmittedSuccessModalOpen(true);
      }
    } catch (e: unknown) {
      setSubmitError(
        e instanceof Error
          ? e.message
          : status === "draft"
            ? "Error saving draft ranking"
            : "Error submitting ranking",
      );
    } finally {
      setSaving(false);
    }
  }

  if (loading) return <div className="text-sm text-gray-500">Loading...</div>;
  if (error) return <div className="text-sm text-red-600">{error}</div>;
  if (!event)
    return <div className="text-sm text-gray-500">Event not found.</div>;
  if (event.event_type?.toLowerCase() === "dinner") {
    return <div className="text-sm text-gray-500">Rankings are not available for dinners.</div>;
  }
  if (delegatesLoading)
    return <div className="text-sm text-gray-500">Loading delegates...</div>;
  if (delegatesError)
    return <div className="text-sm text-red-600">{delegatesError}</div>;

  const overlayDelegate = activeDragId
    ? delegatesMap.get(normalizeId(activeDragId))
    : null;
  const normalizedSubmissionStatus = normalize(submissionStatus || "");
  const isRankingLive =
    normalizedSubmissionStatus === "submitted" ||
    normalizedSubmissionStatus === "complete" ||
    normalizedSubmissionStatus === "confirmed";
  const isSubmittedReadonly = isRankingLive && !submittedSuccessModalOpen;
  const submittedMetaLabel = rankingSubmittedLabel(
    rankingSubmittedByEmail,
    rankingSubmittedAtIso,
  );
  const draftDeadlineLabel = event?.start_date
    ? new Intl.DateTimeFormat("en-US", {
        month: "long",
        day: "numeric",
        year: "numeric",
      }).format(new Date(event.start_date))
    : "Not set";

  if (isSubmittedReadonly) {
    return (
      <div className="w-full">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <Link
            href={`/sponsor/events/${eventId}/delegates`}
            className="text-sm text-blue-700 hover:underline"
          >
            ← Back to Delegates
          </Link>
          <div className="max-w-[min(100%,20rem)] text-left text-xs text-gray-500 sm:max-w-md sm:text-right">
            <span className="inline-flex items-start justify-end gap-2 sm:items-center">
              <span className="mt-0.5 inline-flex shrink-0">
                <RankingSubmittedCheckIcon />
              </span>
              <span className="text-[14px] font-[450] leading-[160%] text-[#4A4E5A]">
                {submittedMetaLabel}
              </span>
            </span>
          </div>
        </div>

        <h1 className="text-2xl font-semibold text-gray-900 mb-6">
          Rank Your Top Prospects
        </h1>

        <div className="space-y-3">
          {rankedDelegates.map((delegate, idx) => (
            <AvailableDelegateCard
              key={delegate.id}
              delegate={delegate}
              rankNumber={idx + 1}
              showDragHandle={false}
              showAddButton={false}
              onViewProfile={() => {
                window.location.href = `/sponsor/events/${eventId}/delegates/${delegate.conference_delegate_id || delegate.id}`;
              }}
              onAddToRanking={() => {}}
            />
          ))}
          {rankedDelegates.length === 0 ? (
            <div className="card-container p-6 text-sm text-gray-500 text-center">
              No ranked delegates yet.
            </div>
          ) : null}
        </div>
      </div>
    );
  }

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCenter}
      onDragStart={(ev) => setActiveDragId(String(ev.active.id))}
      onDragEnd={onDragEnd}
      onDragCancel={() => setActiveDragId(null)}
    >
      <div className="flex flex-col min-[1120px]:flex-row gap-6">
        <div className="w-full min-[1120px]:w-8/12">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <Link
              href={`/sponsor/events/${eventId}/delegates`}
              className="text-sm text-blue-700 hover:underline"
            >
              ← Back to Delegates
            </Link>

            <div className="max-w-[min(100%,20rem)] text-left text-xs text-gray-500 sm:max-w-md sm:text-right">
              <span className="inline-flex items-start justify-end gap-2 sm:items-center">
                {isRankingLive ? (
                  <span className="mt-0.5 inline-flex shrink-0">
                    <RankingSubmittedCheckIcon />
                  </span>
                ) : (
                  <XIcon />
                )}
                <span className="text-[14px] font-[450] leading-[160%] text-[#4A4E5A]">
                  {isRankingLive ? submittedMetaLabel : "Ranking not submitted"}
                </span>
              </span>
            </div>
          </div>

          {!isRankingLive ? (
            <div className="mb-6 rounded-[4px] bg-[#FDECEC] px-3 py-2">
              <div className="inline-flex items-center gap-2 text-sm font-medium text-[#4A4E5A]">
                <XIcon />
                <span>Ranking not submitted</span>
              </div>
              <div className="mt-1 text-sm text-[#4A4E5A]">
                Ranking is not submitted yet.
              </div>
            </div>
          ) : null}

          <h1 className="text-2xl font-semibold text-gray-900 mb-6">
            Rank Your Top Prospects
          </h1>

          <RankingFilters
            search={search}
            onSearchChange={setSearch}
            trackFilter={trackFilter}
            onTrackChange={(value) => setFilterValue("track", value)}
            trackOptions={trackOptions}
          />

          <DroppableContainer id="available">
            <div className="space-y-3">
              {filtered.map((delegate) => (
                <DraggableDelegateCard
                  key={delegate.id}
                  id={delegate.id}
                  delegate={delegate}
                  showAddButton={rankedIds.length < MAX_RANKED_DELEGATES}
                  onViewProfile={() => {
                    window.location.href = `/sponsor/events/${eventId}/delegates/${delegate.conference_delegate_id || delegate.id}`;
                  }}
                  onAddToRanking={() => {
                    setRankedIds((prev) => {
                      if (
                        rankedListContainsId(prev, delegate.id, delegatesMap) ||
                        prev.length >= MAX_RANKED_DELEGATES
                      ) {
                        return prev;
                      }
                      const d = delegatesMap.get(normalizeId(delegate.id));
                      const canonical = d
                        ? d.id || d.conference_delegate_id || delegate.id
                        : delegate.id;
                      return dedupeAndClampRankedIds(
                        [...prev, canonical],
                        delegatesMap,
                        MAX_RANKED_DELEGATES,
                      );
                    });
                  }}
                />
              ))}

              {filtered.length === 0 ? (
                <div className="card-container p-6 text-sm text-gray-500 text-center">
                  No delegates match your filters.
                </div>
              ) : null}
            </div>
          </DroppableContainer>
        </div>

        <RankingSidebar
          rankedDelegates={rankedDelegates}
          totalDelegates={delegates.length}
          rankedIds={rankedIds}
          saving={saving}
          isDirty={isDirty}
          onSaveDraft={() => handleSubmitRanking("draft")}
          onSubmit={() => setSubmitConfirmModalOpen(true)}
          onRemove={(delegateId) =>
            setRankedIds((prev) => {
              const dropKey = delegateIdentityKeyFromRankedId(
                delegateId,
                delegatesMap,
              );
              return prev.filter(
                (id) =>
                  delegateIdentityKeyFromRankedId(id, delegatesMap) !== dropKey,
              );
            })
          }
        />
      </div>

      {submitError ? (
        <div className="mt-4 text-sm text-red-600">{submitError}</div>
      ) : null}

      <DragOverlay>
        {overlayDelegate ? <OverlayCard delegate={overlayDelegate} /> : null}
      </DragOverlay>

      {draftSavedModalOpen ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 px-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-8 text-center shadow-xl">
            <div className="mx-auto mb-4 flex justify-center">
              <svg
                xmlns="http://www.w3.org/2000/svg"
                width="32"
                height="32"
                viewBox="0 0 32 32"
                fill="none"
                aria-hidden
              >
                <path
                  d="M32 16C32 24.8366 24.8366 32 16 32C7.16344 32 0 24.8366 0 16C0 7.16344 7.16344 0 16 0C24.8366 0 32 7.16344 32 16ZM24.0606 9.93934C23.4749 9.35355 22.5251 9.35355 21.9393 9.93934C21.9252 9.95349 21.9119 9.96847 21.8995 9.98421L14.9548 18.8335L10.7678 14.6464C10.182 14.0607 9.23222 14.0607 8.64643 14.6464C8.06065 15.2322 8.06065 16.182 8.64643 16.7678L13.9393 22.0607C14.5251 22.6464 15.4749 22.6464 16.0606 22.0607C16.0737 22.0476 16.086 22.0339 16.0975 22.0195L24.0819 12.0389C24.6463 11.4516 24.6392 10.5179 24.0606 9.93934Z"
                  fill="#059669"
                />
              </svg>
            </div>
            <h3 className="text-xl font-bold text-gray-900">
              Draft Saved Successfully
            </h3>
            <p className="mt-2 text-sm text-gray-600">
              You can return to edit your rankings before the deadline.
            </p>
            <p className="mt-3 text-sm text-gray-700">
              <span className="font-semibold">Deadline: </span>
              {draftDeadlineLabel}
            </p>
            <button
              type="button"
              onClick={() => setDraftSavedModalOpen(false)}
              className="btn-primary mt-6 w-full"
            >
              Continue Editing
            </button>
          </div>
        </div>
      ) : null}

      {submitConfirmModalOpen ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 px-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-8 text-center shadow-xl">
            <div className="mx-auto mb-4 flex justify-center">
              <svg
                xmlns="http://www.w3.org/2000/svg"
                width="32"
                height="32"
                viewBox="0 0 32 32"
                fill="none"
                aria-hidden
              >
                <path
                  d="M17.963 3.13284C17.0753 1.62239 14.9309 1.62239 14.0432 3.13284L0.329252 26.4662C-0.584814 28.0214 0.512557 30 2.28918 30H29.717C31.4936 30 32.591 28.0214 31.6769 26.4662L17.963 3.13284ZM16 10C17.0708 10 17.9075 10.9246 17.801 11.9901L17.0995 19.005C17.043 19.5698 16.5677 20 16 20C15.4323 20 14.957 19.5698 14.9005 19.005L14.199 11.9901C14.0925 10.9246 14.9292 10 16 10ZM16.0031 22C17.1077 22 18.0031 22.8954 18.0031 24C18.0031 25.1046 17.1077 26 16.0031 26C14.8985 26 14.0031 25.1046 14.0031 24C14.0031 22.8954 14.8985 22 16.0031 22Z"
                  fill="#D97706"
                />
              </svg>
            </div>
            <h3 className="text-xl font-bold text-gray-900">Confirm Submission</h3>
            <p className="mt-2 text-sm text-gray-600">
              Are you sure you want to submit your final rankings?
            </p>
            <p className="mt-2 text-sm font-bold text-gray-800">
              You cannot edit after submission!
            </p>
            <div className="mt-6 flex items-center gap-3">
              <button
                type="button"
                className="btn-secondary w-1/2"
                onClick={() => setSubmitConfirmModalOpen(false)}
                disabled={saving}
              >
                Cancel
              </button>
              <button
                type="button"
                className="btn-primary w-1/2"
                onClick={async () => {
                  setSubmitConfirmModalOpen(false);
                  await handleSubmitRanking("submitted");
                }}
                disabled={saving}
              >
                Submit Final Ranking
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {submittedSuccessModalOpen ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 px-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-8 text-center shadow-xl">
            <div className="mx-auto mb-4 flex justify-center">
              <svg
                xmlns="http://www.w3.org/2000/svg"
                width="32"
                height="32"
                viewBox="0 0 32 32"
                fill="none"
                aria-hidden
              >
                <path
                  d="M32 16C32 24.8366 24.8366 32 16 32C7.16344 32 0 24.8366 0 16C0 7.16344 7.16344 0 16 0C24.8366 0 32 7.16344 32 16ZM24.0606 9.93934C23.4749 9.35355 22.5251 9.35355 21.9393 9.93934C21.9252 9.95349 21.9119 9.96847 21.8995 9.98421L14.9548 18.8335L10.7678 14.6464C10.182 14.0607 9.23222 14.0607 8.64643 14.6464C8.06065 15.2322 8.06065 16.182 8.64643 16.7678L13.9393 22.0607C14.5251 22.6464 15.4749 22.6464 16.0606 22.0607C16.0737 22.0476 16.086 22.0339 16.0975 22.0195L24.0819 12.0389C24.6463 11.4516 24.6392 10.5179 24.0606 9.93934Z"
                  fill="#059669"
                />
              </svg>
            </div>
            <h3 className="text-xl font-bold text-gray-900">
              Ranking Submitted Successfully
            </h3>
            <p className="mt-2 text-sm text-gray-600">
              Thank you! We&apos;ll notify you when conference schedule is
              available.
            </p>
            <div
              className="mt-4 rounded-lg px-4 py-3 text-left"
              style={{
                borderRadius: "var(--Spacing-2, 8px)",
                background: "var(--layout-bg-semi-light-grey, #EDEEF1)",
              }}
            >
              <h5 className="text-sm font-bold text-gray-900">What&apos;s next:</h5>
              <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-gray-700">
                <li>We&apos;ll generate meeting matches</li>
                <li>You&apos;ll receive an email confirmation</li>
                <li>Schedule will be available - 1 week before conference</li>
              </ul>
            </div>
            <div className="mt-6 flex items-center gap-3">
              <button
                type="button"
                className="btn-secondary w-1/2"
                onClick={() => {
                  setSubmittedSuccessModalOpen(false);
                  router.push("/sponsor");
                }}
              >
                Return To Dashboard
              </button>
              <button
                type="button"
                className="btn-primary w-1/2"
                onClick={() => setSubmittedSuccessModalOpen(false)}
              >
                View Submitted Rankings
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </DndContext>
  );
}

export default function SponsorRankDelegatesPage() {
  return (
    <ListControlsProvider initialSort="name">
      <SponsorRankingContent />
    </ListControlsProvider>
  );
}
