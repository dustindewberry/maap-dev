"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { useEventData, EventDelegate } from "../../EventDataContext";
import {
  DndContext,
  DragEndEvent,
  DragOverlay,
  PointerSensor,
  useSensor,
  useSensors,
  closestCenter,
  useDroppable,
  useDraggable,
} from "@dnd-kit/core";
import {
  SortableContext,
  useSortable,
  verticalListSortingStrategy,
  arrayMove,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { apiFetch } from "@/lib/apiFetch";
import { refreshDashboardMetaForEvent } from "../../../../lib/utils/eventDashboardMetaCache";
import {
  GripIcon,
  CloseIcon,
  CheckIconSmall,
  XIcon,
} from "../../../../lib/components/Icons";
import { SearchInput } from "../../../../lib/components/SearchInput/SearchInput";
import {
  FilterSelect,
  type FilterOption,
} from "../../../../lib/components/FilterSelect/FilterSelect";

const MAX_RANKED_DELEGATES = 15;

// ---- Helpers ----
function fullName(d: EventDelegate) {
  return `${d.first_name ?? ""} ${d.last_name ?? ""}`.trim();
}

function normalize(s: string) {
  return (s || "").toLowerCase().trim();
}

function delegateIdentityKeyAdmin(d: EventDelegate): string {
  return normalize(d.id || d.conference_delegate_id);
}

function getDelegateByRankedId(
  id: string,
  delegatesById: Map<string, EventDelegate>,
): EventDelegate | undefined {
  return delegatesById.get(id) ?? delegatesById.get(normalize(id));
}

function delegateIdentityKeyFromRankedIdAdmin(
  id: string,
  delegatesById: Map<string, EventDelegate>,
): string {
  const d = getDelegateByRankedId(id, delegatesById);
  return d ? delegateIdentityKeyAdmin(d) : normalize(id);
}

function dedupeAndClampRankedIdsAdmin(
  ids: string[],
  delegatesById: Map<string, EventDelegate>,
  max: number,
): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of ids) {
    const d = getDelegateByRankedId(raw, delegatesById);
    const key = delegateIdentityKeyFromRankedIdAdmin(raw, delegatesById);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(d ? d.id : raw);
    if (out.length >= max) break;
  }
  return out;
}

function rankedListContainsIdAdmin(
  rankedIds: string[],
  candidateId: string,
  delegatesById: Map<string, EventDelegate>,
): boolean {
  const key = delegateIdentityKeyFromRankedIdAdmin(candidateId, delegatesById);
  return rankedIds.some(
    (x) => delegateIdentityKeyFromRankedIdAdmin(x, delegatesById) === key,
  );
}

function indexOfRankedIdInListAdmin(
  rankedIds: string[],
  candidateId: string,
  delegatesById: Map<string, EventDelegate>,
): number {
  const key = delegateIdentityKeyFromRankedIdAdmin(candidateId, delegatesById);
  return rankedIds.findIndex(
    (x) => delegateIdentityKeyFromRankedIdAdmin(x, delegatesById) === key,
  );
}

function formatSubmissionDate(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString("en-US", {
    month: "long",
    day: "numeric",
    year: "numeric",
  });
}

function initialsFromDelegate(d: EventDelegate) {
  const a = (d.first_name || "").trim()[0] || "";
  const b = (d.last_name || "").trim()[0] || "";
  return (a + b).toUpperCase() || "—";
}

function getDelegateData(delegate: EventDelegate) {
  const d = delegate as EventDelegate & {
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

function Avatar({ d }: { d: EventDelegate }) {
  const url = (d as any).headshot_url || "";
  const [imgOk, setImgOk] = useState(Boolean(url));

  return (
    <div className="h-12 w-12 overflow-hidden rounded-[4px] bg-gray-100 flex items-center justify-center ring-1 ring-gray-200">
      {url && imgOk ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={url}
          alt={fullName(d) || "Delegate"}
          className="h-full w-full object-cover"
          onError={() => setImgOk(false)}
        />
      ) : (
        <span className="text-xs font-semibold text-gray-700">
          {initialsFromDelegate(d)}
        </span>
      )}
    </div>
  );
}

// Position Badge Component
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
        fontFamily: "Circular Std",
        fontWeight: 450,
        lineHeight: "150%",
      }}
    >
      {position}
    </div>
  );
}

// Sortable item for ranked list
function SortableRankedItem({
  id,
  d,
  index,
  onRemove,
}: {
  id: string;
  d: EventDelegate;
  index: number;
  onRemove: () => void;
}) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id });

  const style: React.CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0 : 1,
  };

  return (
    <div
      ref={setNodeRef}
      style={{ ...style, gap: "8px" }}
      className="bg-white rounded-lg p-3 flex items-center"
    >
      <div
        className="flex-shrink-0 cursor-grab active:cursor-grabbing"
        {...attributes}
        {...listeners}
      >
        <GripIcon />
      </div>
      <PositionBadge position={index + 1} />
      <Avatar d={d} />
      <div className="min-w-0 flex-1">
        <div className="font-semibold text-sm text-gray-900 truncate">
          {fullName(d) || "—"}
        </div>
        <div className="text-xs text-gray-600 truncate">
          {d.company?.name || "—"}
          {d.title ? ", " : ""}
          {d.title || ""}
          {d.track?.name ? "\u00A0\u00A0|\u00A0\u00A0" : ""}
          {d.track?.name || ""}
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

// Delegate Card for available list
function DelegateCard({
  d,
  eventId,
  sponsorshipId,
  onAddToRanking,
  rankNumber,
  showDragHandle = true,
  showAddButton = true,
}: {
  d: EventDelegate;
  eventId: string;
  sponsorshipId?: string;
  onAddToRanking: () => void;
  rankNumber?: number;
  showDragHandle?: boolean;
  showAddButton?: boolean;
}) {
  const [expanded, setExpanded] = useState(false);
  const delegateData = getDelegateData(d);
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
    <div className="rounded-xl border border-[#C9DAF5] bg-white py-3 px-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex items-start sm:items-center gap-3 sm:gap-4 min-w-0 flex-1">
        {showDragHandle ? (
          <div className="flex-shrink-0 text-gray-400">
            <GripIcon />
          </div>
        ) : null}
        {typeof rankNumber === "number" ? (
          <PositionBadge position={rankNumber} />
        ) : null}
        <Avatar d={d} />
        <div className="min-w-0 flex-1">
          <div className="break-words font-semibold text-sm sm:text-base text-gray-900">
            {fullName(d) || "—"}
          </div>
          <div className="mt-1 break-words text-xs sm:text-sm text-gray-600">
            {d.company?.name || "—"}
            {d.title ? ", " : ""}
            <span className="font-semibold">{d.title || ""}</span>
            {d.track?.name ? "\u00A0\u00A0|\u00A0\u00A0" : ""}
            {d.track?.name || ""}
          </div>
          {hasLongFormDetails ? (
            <>
              <div
                className={`overflow-hidden transition-all duration-300 ease-in-out ${
                  expanded ? "max-h-80 opacity-100 mt-2" : "max-h-0 opacity-0"
                }`}
              >
                <div className="space-y-2 text-xs sm:text-sm text-gray-700">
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
      <div className="flex w-full min-w-0 flex-col gap-2 sm:w-auto sm:flex-shrink-0 sm:flex-row sm:items-center sm:justify-end">
        {hasBadgeLabels ? (
          <div className="flex min-w-0 max-w-full flex-wrap items-center justify-start gap-1.5 sm:max-w-[280px] sm:justify-end">
            {delegateData.companyRevenue ? (
              <span className="inline-flex max-w-[150px] min-w-0 items-center gap-1 badge-green-small">
                <span className="truncate">{delegateData.companyRevenue}</span>
              </span>
            ) : null}
            {delegateData.companySize ? (
              <span className="inline-flex max-w-[150px] min-w-0 items-center gap-1 badge-green-small">
                <span className="truncate">{delegateData.companySize}</span>
              </span>
            ) : null}
            {delegateData.reportsCount ? (
              <span className="inline-flex max-w-[150px] min-w-0 items-center gap-1 badge-green-small">
                <span className="truncate">{delegateData.reportsCount}</span>
              </span>
            ) : null}
            {delegateData.totalBudget ? (
              <span className="inline-flex max-w-[150px] min-w-0 items-center gap-1 badge-green-small">
                <span className="truncate">{delegateData.totalBudget}</span>
              </span>
            ) : null}
            {delegateData.timeline ? (
              <span className="inline-flex max-w-[150px] min-w-0 items-center gap-1 badge-green-small">
                <span className="truncate">
                  {delegateData.timeline.length > 20
                    ? `${delegateData.timeline.slice(0, 20)}..`
                    : delegateData.timeline}
                </span>
              </span>
            ) : null}
          </div>
        ) : null}
        <div className="flex items-center gap-2 flex-shrink-0">
          <Link
            href={
              sponsorshipId
                ? `/admin/events/${eventId}/delegates/${d.id}?source=ranking&sponsorshipId=${sponsorshipId}`
                : `/admin/events/${eventId}/delegates/${d.id}`
            }
            className="inline-flex h-10 items-center justify-center rounded-full border border-[#0D5EBF] bg-white px-4 text-xs sm:text-sm font-medium text-[#0D5EBF] hover:bg-[#EEF5FF] transition-colors whitespace-nowrap"
          >
            Delegate profile
          </Link>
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

// Draggable overlay preview
function OverlayCard({ d }: { d: EventDelegate }) {
  return (
    <div className="w-full max-w-[600px] opacity-95 rotate-2 scale-105">
      <div className="rounded-xl border-2 border-[#0D5EBF] bg-white py-3 px-4 shadow-2xl">
        <div className="flex items-center gap-3">
          <div className="flex-shrink-0 text-gray-400">
            <GripIcon />
          </div>
          <Avatar d={d} />
          <div className="min-w-0 flex-1">
            <div className="font-semibold text-sm text-gray-900 truncate">
              {fullName(d) || "—"}
            </div>
            <div className="text-xs text-gray-600 truncate">
              {d.company?.name || "—"}
              {d.title ? ", " : ""}
              <span className="font-semibold">{d.title || ""}</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function RankingClient({
  eventId,
  sponsorshipId,
}: {
  eventId: string;
  sponsorshipId: string;
}) {
  const router = useRouter();
  const { event, loading, error } = useEventData();

  const [search, setSearch] = useState("");
  const [trackFilter, setTrackFilter] = useState("");
  const [rankedIds, setRankedIds] = useState<string[]>([]);
  const [initialRankedIds, setInitialRankedIds] = useState<string[]>([]);
  const [activeDragId, setActiveDragId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [submissionStatus, setSubmissionStatus] = useState<string | null>(null);
  const [submittedAt, setSubmittedAt] = useState<string | null>(null);
  const [submittedBy, setSubmittedBy] = useState<string | null>(null);
  const [draftSavedModalOpen, setDraftSavedModalOpen] = useState(false);
  const [submitConfirmModalOpen, setSubmitConfirmModalOpen] = useState(false);
  const [submittedSuccessModalOpen, setSubmittedSuccessModalOpen] =
    useState(false);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 8 } }),
  );

  const delegates = event?.delegates ?? [];

  const delegatesById = useMemo(() => {
    const map = new Map<string, EventDelegate>();
    for (const d of delegates) {
      map.set(d.id, d);
      map.set(normalize(d.id), d);
      if (d.conference_delegate_id) {
        map.set(d.conference_delegate_id, d);
        map.set(normalize(d.conference_delegate_id), d);
      }
    }
    return map;
  }, [delegates]);

  const sponsorName = useMemo(() => {
    const s = event?.sponsors?.find((x: any) => x.id === sponsorshipId);
    return s?.sponsor_company?.company?.name || "Sponsor";
  }, [event, sponsorshipId]);

  const trackOptions = useMemo<FilterOption[]>(() => {
    const tracks = new Map<string, string>();
    delegates.forEach((d) => {
      if (d.track?.id) tracks.set(d.track.id, d.track.name);
    });
    return Array.from(tracks.entries())
      .sort((a, b) => a[1].localeCompare(b[1]))
      .map(([value, label]) => ({ value, label }));
  }, [delegates]);

  const availableDelegates = useMemo(() => {
    const q = normalize(search);

    return delegates
      .filter(
        (d) =>
          !rankedIds.some(
            (rid) =>
              delegateIdentityKeyFromRankedIdAdmin(rid, delegatesById) ===
              delegateIdentityKeyAdmin(d),
          ),
      )
      .filter((d) => {
        if (!q) return true;
        const hay = [
          fullName(d),
          d.email,
          d.title,
          d.company?.name,
          d.track?.name,
        ]
          .filter(Boolean)
          .map((x) => normalize(String(x)))
          .join(" ");
        return hay.includes(q);
      })
      .filter((d) => {
        if (!trackFilter) return true;
        return d.track?.id === trackFilter;
      });
  }, [delegates, rankedIds, search, trackFilter, delegatesById]);

  const rankedDelegates = useMemo(() => {
    return rankedIds
      .map((id) => getDelegateByRankedId(id, delegatesById))
      .filter(Boolean) as EventDelegate[];
  }, [rankedIds, delegatesById]);

  const isDirty = useMemo(() => {
    if (rankedIds.length !== initialRankedIds.length) return true;
    for (let i = 0; i < rankedIds.length; i++) {
      if (rankedIds[i] !== initialRankedIds[i]) return true;
    }
    return false;
  }, [rankedIds, initialRankedIds]);

  useEffect(() => {
    (async () => {
      try {
        const res = await apiFetch(
          `/api/events/${eventId}/rankings/${sponsorshipId}/`,
        );
        if (!res.ok) return;

        const data = await res.json();

        const ids: string[] = Array.isArray(data?.items)
          ? data.items
              .slice()
              .sort((a: any, b: any) => (a.rank ?? 0) - (b.rank ?? 0))
              .map((x: any) => String(x.delegate))
              .filter(Boolean)
          : [];

        const filtered = ids.filter((id) =>
          getDelegateByRankedId(id, delegatesById),
        );
        const cappedIds = dedupeAndClampRankedIdsAdmin(
          filtered,
          delegatesById,
          MAX_RANKED_DELEGATES,
        );
        setRankedIds(cappedIds);
        setInitialRankedIds(cappedIds);
        setSubmissionStatus(data?.status ?? null);
        setSubmittedAt(data?.submitted_at ?? null);
        setSubmittedBy(
          data?.submitted_by_name ??
            data?.submitted_by ??
            data?.submitted_by_user_name ??
            data?.updated_by_name ??
            null,
        );
      } catch {
        // ignore
      }
    })();
  }, [eventId, sponsorshipId, delegatesById]);

  useEffect(() => {
    if (delegates.length === 0) return;
    setRankedIds((prev) => {
      const next = dedupeAndClampRankedIdsAdmin(
        prev,
        delegatesById,
        MAX_RANKED_DELEGATES,
      );
      return next.length === prev.length && next.every((v, i) => v === prev[i])
        ? prev
        : next;
    });
  }, [delegates.length, delegatesById]);

  function onDragEnd(ev: DragEndEvent) {
    const { active, over } = ev;
    setActiveDragId(null);

    if (!over) return;

    const activeId = String(active.id);
    const overId = String(over.id);

    setRankedIds((prev) => {
      const activeInRanked = rankedListContainsIdAdmin(
        prev,
        activeId,
        delegatesById,
      );
      const overInRanked = rankedListContainsIdAdmin(
        prev,
        overId,
        delegatesById,
      );

      if (activeInRanked && overInRanked) {
        const oldIndex = indexOfRankedIdInListAdmin(
          prev,
          activeId,
          delegatesById,
        );
        const newIndex = indexOfRankedIdInListAdmin(
          prev,
          overId,
          delegatesById,
        );
        if (oldIndex === -1 || newIndex === -1 || oldIndex === newIndex)
          return prev;
        return dedupeAndClampRankedIdsAdmin(
          arrayMove(prev, oldIndex, newIndex),
          delegatesById,
          MAX_RANKED_DELEGATES,
        );
      }

      if (!activeInRanked && (overId === "ranked" || overInRanked)) {
        if (
          rankedListContainsIdAdmin(prev, activeId, delegatesById) ||
          prev.length >= MAX_RANKED_DELEGATES
        ) {
          return prev;
        }

        const d = getDelegateByRankedId(activeId, delegatesById);
        const canonical = d ? d.id : activeId;

        if (overInRanked) {
          const overIndex = indexOfRankedIdInListAdmin(
            prev,
            overId,
            delegatesById,
          );
          if (overIndex >= 0) {
            const next = [...prev];
            next.splice(overIndex, 0, canonical);
            return dedupeAndClampRankedIdsAdmin(
              next,
              delegatesById,
              MAX_RANKED_DELEGATES,
            );
          }
        }

        return dedupeAndClampRankedIdsAdmin(
          [...prev, canonical],
          delegatesById,
          MAX_RANKED_DELEGATES,
        );
      }

      if (activeInRanked && overId === "available") {
        const dropKey = delegateIdentityKeyFromRankedIdAdmin(
          activeId,
          delegatesById,
        );
        return prev.filter(
          (id) =>
            delegateIdentityKeyFromRankedIdAdmin(id, delegatesById) !== dropKey,
        );
      }

      return prev;
    });
  }

  async function submitRanking(status: "submitted" | "draft" = "submitted") {
    setSaving(true);
    try {
      const payload = {
        status,
        items: rankedIds.map((delegateId, idx) => ({
          delegate_id: delegateId,
          rank: idx + 1,
        })),
      };

      const ENABLE_RANKING_SUBMIT_API = true;
      let updated: any = null;
      if (ENABLE_RANKING_SUBMIT_API) {
        const res = await apiFetch(
          `/api/events/${eventId}/rankings/${sponsorshipId}/`,
          {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload),
          },
        );

        if (!res.ok) {
          const data = await res.json().catch(() => ({}));
          throw new Error(
            data?.detail ||
              (status === "draft"
                ? "Failed to save draft ranking"
                : "Failed to submit ranking"),
          );
        }
        updated = await res.json().catch(() => null);
      } else {
        // API temporarily disabled to iterate on modal/layout.
        updated = {
          submitted_at: new Date().toISOString(),
          submitted_by_name: "admin",
        };
      }

      setInitialRankedIds(rankedIds);
      setSubmissionStatus(status);
      setSubmittedAt(updated?.submitted_at ?? new Date().toISOString());
      setSubmittedBy(
        updated?.submitted_by_name ??
          updated?.submitted_by ??
          updated?.submitted_by_user_name ??
          updated?.updated_by_name ??
          null,
      );
      void refreshDashboardMetaForEvent(eventId);
      if (status === "draft") {
        setDraftSavedModalOpen(true);
      } else {
        setSubmittedSuccessModalOpen(true);
      }
    } catch (e: any) {
      alert(
        e?.message ||
          (status === "draft"
            ? "Error saving draft ranking"
            : "Error submitting ranking"),
      );
    } finally {
      setSaving(false);
    }
  }

  const overlayDelegate = activeDragId
    ? getDelegateByRankedId(activeDragId, delegatesById)
    : null;

  if (loading) return <div className="text-sm text-gray-500">Loading…</div>;
  if (error) return <div className="text-sm text-red-600">{error}</div>;
  if (!event)
    return <div className="text-sm text-gray-500">No event data.</div>;
  if (event.event_type?.toLowerCase() === "dinner") {
    return <div className="text-sm text-gray-500">Rankings are not available for dinners.</div>;
  }

  const total = delegates.length;
  const rankedCount = rankedIds.length;
  const draftDeadlineLabel = event?.start_date
    ? new Intl.DateTimeFormat("en-US", {
        month: "long",
        day: "numeric",
        year: "numeric",
      }).format(new Date(event.start_date))
    : "Not set";

  const isSubmittedReadonly =
    normalize(submissionStatus || "") === "submitted" &&
    !submittedSuccessModalOpen;
  const isRankingLive = isSubmittedReadonly;
  const submittedDateLabel = formatSubmissionDate(submittedAt);
  const submitterName = submittedBy || "admin";
  const submittedMetaLabel = submittedDateLabel
    ? `Submitted by ${submitterName} on ${submittedDateLabel}`
    : `Submitted by ${submitterName}`;

  if (isSubmittedReadonly) {
    return (
      <div className="w-full">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <Link
            href={`/admin/events/${eventId}/sponsors`}
            className="text-sm text-blue-700 hover:underline"
          >
            ← Back to Sponsors
          </Link>
          <div className="text-xs text-gray-500">
            <span className="inline-flex items-center gap-2">
              <CheckIconSmall />
              <span>Ranking Submitted</span>
            </span>
          </div>
        </div>

        <h1 className="text-2xl font-semibold text-gray-900 mb-6">
          Rank Delegates
        </h1>
        <div className="mb-6 rounded-[4px] bg-[#E3F5EA] px-3 py-2">
          <div className="inline-flex items-center gap-2 text-sm font-medium text-[#4A4E5A]">
            <CheckIconSmall />
            <span>{submittedMetaLabel}</span>
          </div>
          <div className="mt-1 text-sm text-[#4A4E5A]">
            Rankings are locked and cannot be edited
          </div>
        </div>
        <div className="text-sm text-gray-600 mb-6">
          Sponsor: <span className="font-medium">{sponsorName}</span>
        </div>

        <div className="space-y-3">
          {rankedDelegates.map((d, idx) => (
            <DelegateCard
              key={d.id}
              d={d}
              eventId={eventId}
              sponsorshipId={sponsorshipId}
              rankNumber={idx + 1}
              showDragHandle={false}
              showAddButton={false}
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
      <div className="flex flex-col lg:flex-row gap-6">
        {/* Left side - 8/12 width */}
        <div className="w-full lg:w-8/12">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <Link
              href={`/admin/events/${eventId}/sponsors`}
              className="text-sm text-blue-700 hover:underline"
            >
              ← Back to Sponsors
            </Link>

            <div className="text-xs text-gray-500">
              <span className="inline-flex items-center gap-2">
                {isRankingLive ? <CheckIconSmall /> : <XIcon />}
                <span>
                  {isRankingLive
                    ? "Ranking Submitted"
                    : "Ranking not submitted"}
                </span>
              </span>
            </div>
          </div>

          {/* Heading */}
          <h1 className="text-2xl font-semibold text-gray-900 mb-6">
            Rank Delegates
          </h1>
          <div className="text-sm text-gray-600 mb-6">
            Sponsor: <span className="font-medium">{sponsorName}</span>
          </div>

          {/* Search */}
          <div className="mb-6 flex flex-col min-[1120px]:flex-row gap-3 min-[1120px]:gap-4">
            <div className="w-full min-[1120px]:flex-1">
              <SearchInput
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search delegates"
              />
            </div>
            <div className="flex gap-3 flex-wrap min-[1120px]:flex-nowrap min-[1120px]:flex-shrink-0">
              <FilterSelect
                label="Filter by:"
                options={trackOptions}
                value={trackFilter}
                onChange={(e) => setTrackFilter(e.target.value)}
                placeholder="All Tracks"
                style={{ width: "140px" }}
              />
            </div>
          </div>

          {/* Delegate List */}
          <DroppableContainer id="available">
            <div className="space-y-3">
              {availableDelegates.map((d) => (
                <DraggableDelegateCard
                  key={d.id}
                  id={d.id}
                  delegate={d}
                  eventId={eventId}
                  sponsorshipId={sponsorshipId}
                  onAddToRanking={() => {
                    setRankedIds((prev) => {
                      if (
                        rankedListContainsIdAdmin(prev, d.id, delegatesById) ||
                        prev.length >= MAX_RANKED_DELEGATES
                      ) {
                        return prev;
                      }
                      const canonical = d.id;
                      return dedupeAndClampRankedIdsAdmin(
                        [...prev, canonical],
                        delegatesById,
                        MAX_RANKED_DELEGATES,
                      );
                    });
                  }}
                />
              ))}

              {availableDelegates.length === 0 && (
                <div className="card-container p-6 text-sm text-gray-500 text-center">
                  No delegates match your search.
                </div>
              )}
            </div>
          </DroppableContainer>
        </div>

        {/* Right side - Ranking Sidebar - 4/12 width */}
        <div className="w-full lg:w-4/12 bg-[#F7F8F8] rounded-xl p-6 flex flex-col lg:sticky lg:top-6 lg:h-[calc(100vh-3rem)] lg:overflow-hidden">
          {/* Header with count */}
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-lg font-semibold text-gray-900">
              Ranking List
            </h2>
            <span
              className="px-[10px] py-1 rounded-[4px] text-sm font-medium"
              style={{
                background: "#E3F5EA",
                color: "#15803D",
              }}
            >
              {rankedCount}/{Math.min(total, MAX_RANKED_DELEGATES)}
            </span>
          </div>

          {/* Ranked delegates list */}
          <DroppableContainer
            id="ranked"
            className="flex-1 min-h-0 mb-4 rounded-xl p-0"
          >
            <div className="h-full min-h-[260px] space-y-3 overflow-y-auto pr-1">
              {rankedDelegates.length > 0 ? (
                <SortableContext
                  items={rankedIds}
                  strategy={verticalListSortingStrategy}
                >
                  <div className="space-y-3">
                    {rankedDelegates.map((d, idx) => {
                      const rowId = rankedIds[idx] ?? d.id;
                      return (
                        <SortableRankedItem
                          key={rowId}
                          id={rowId}
                          d={d}
                          index={idx}
                          onRemove={() =>
                            setRankedIds((prev) => {
                              const dropKey =
                                delegateIdentityKeyFromRankedIdAdmin(
                                  rowId,
                                  delegatesById,
                                );
                              return prev.filter(
                                (x) =>
                                  delegateIdentityKeyFromRankedIdAdmin(
                                    x,
                                    delegatesById,
                                  ) !== dropKey,
                              );
                            })
                          }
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
              onClick={() => submitRanking("draft")}
              className="btn-secondary w-1/2"
              style={{ padding: "12px" }}
              disabled={saving || !isDirty}
            >
              {saving ? "Saving…" : "Save Draft"}
            </button>
            <button
              onClick={() => setSubmitConfirmModalOpen(true)}
              className="btn-primary w-1/2"
              style={{ padding: "12px" }}
              disabled={saving || !isDirty || rankedIds.length === 0}
            >
              {saving ? "Submitting…" : "Submit Ranking"}
            </button>
          </div>
        </div>
      </div>

      <DragOverlay>
        {overlayDelegate ? <OverlayCard d={overlayDelegate} /> : null}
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
                  await submitRanking("submitted");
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
                  router.push(`/admin/events/${eventId}`);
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

// Droppable container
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

// Draggable delegate card for available list
function DraggableDelegateCard({
  id,
  delegate,
  eventId,
  sponsorshipId,
  onAddToRanking,
  showAddButton = true,
}: {
  id: string;
  delegate: EventDelegate;
  eventId: string;
  sponsorshipId?: string;
  onAddToRanking: () => void;
  showAddButton?: boolean;
}) {
  const { attributes, listeners, setNodeRef, transform, isDragging } =
    useDraggable({ id });

  const style: React.CSSProperties = {
    transform: CSS.Translate.toString(transform),
    opacity: isDragging ? 0 : 1,
    cursor: isDragging ? "grabbing" : "grab",
  };

  return (
    <div ref={setNodeRef} style={style} {...attributes} {...listeners}>
      <DelegateCard
        d={delegate}
        eventId={eventId}
        sponsorshipId={sponsorshipId}
        onAddToRanking={onAddToRanking}
        showAddButton={showAddButton}
      />
    </div>
  );
}
