"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { EventSponsor, useEventData } from "../EventDataContext";
import { useRankingStatusMap } from "../useRankingStatusMap";
import { SearchInput } from "../../../lib/components/SearchInput/SearchInput";
import { FilterSelect } from "../../../lib/components/FilterSelect/FilterSelect";
import { SortSelect } from "../../../lib/components/SortSelect/SortSelect";
import { SortButton } from "../../../lib/components/SortButton/SortButton";
import { FilterModal } from "../../../lib/components/FilterModal/FilterModal";
import { TrophyIcon, CheckIconSmall, XIcon } from "../../../lib/components/Icons";
import SlotBlocksModal from "../components/SlotBlocksModal";

type StatusFilter = "all" | "active" | "inactive" | "other";
type SortKey = "tier" | "name";

function normalize(s: string) {
  return (s || "").toLowerCase().trim();
}

function companyName(s: EventSponsor) {
  return s.sponsor_company?.company?.name || "";
}

function companyType(s: EventSponsor) {
  return s.sponsor_company?.company?.company_type || "";
}

function initials(name: string) {
  const parts = name.split(" ").filter(Boolean);
  const a = parts[0]?.[0] || "";
  const b = parts[1]?.[0] || "";
  const out = (a + b).toUpperCase();
  return out || "—";
}

function statusBucket(status: string): StatusFilter {
  const s = normalize(status);
  if (s === "active") return "active";
  if (s === "inactive") return "inactive";
  return "other";
}

function badgeClasses(kind: "green" | "gray" | "red" | "blue") {
  switch (kind) {
    case "green":
      return "bg-green-50 text-green-700 ring-green-600/20";
    case "red":
      return "bg-red-50 text-red-700 ring-red-600/20";
    case "blue":
      return "bg-blue-50 text-blue-700 ring-blue-600/20";
    default:
      return "bg-gray-50 text-gray-700 ring-gray-600/20";
  }
}

function statusBadge(status: string) {
  const b = statusBucket(status);
  if (b === "active") return { label: "Active", cls: badgeClasses("green") };
  if (b === "inactive") return { label: "Inactive", cls: badgeClasses("red") };
  return { label: status || "Other", cls: badgeClasses("gray") };
}

function tierPriority(s: EventSponsor) {
  // If sponsorship_level has priority use it; otherwise bucket unknown tiers lower
  // Higher number = higher tier; for sorting we can sort desc by priority.
  return s.sponsorship_level?.priority ?? 0;
}

function tierLabel(s: EventSponsor) {
  return s.sponsorship_level?.name || s.sponsorship_level_name || "—";
}

function sponsorTrackLabel(s: EventSponsor) {
  const sAny = s as any;
  return (
    sAny.track?.name ||
    sAny.tracks[0] ||
    sAny.sponsor_company?.track?.name ||
    "HCT33"
  );
}

function getTierBadgeColor(tier: string): "blue" | "gray" | "yellow" {
  const normalized = tier.toLowerCase();
  if (normalized.includes("diamond")) return "blue";
  if (normalized.includes("gold")) return "yellow";
  if (normalized.includes("silver")) return "gray";
  return "gray"; // default
}

function getTierBadgeClasses(color: "blue" | "gray" | "yellow") {
  switch (color) {
    case "blue":
      return "badge-tier-blue";
    case "yellow":
      return "badge-tier-yellow";
    default:
      return "badge-tier-gray";
  }
}


export default function SponsorsClient() {
  const { event, loading, error, reloadEvent } = useEventData();
  const isDinner = event?.event_type?.toLowerCase() === "dinner";
  const [slotModalOpen, setSlotModalOpen] = useState(false);
  const [slotModalSponsorId, setSlotModalSponsorId] = useState<string | null>(null);
  const [slotModalTitle, setSlotModalTitle] = useState<string>("");

  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<StatusFilter>("all");
  const [tier, setTier] = useState<string>(""); // by sponsorship_level_name
  const [sortBy, setSortBy] = useState<SortKey>("tier");
  const [isFilterModalOpen, setIsFilterModalOpen] = useState(false);
  const [isSortModalOpen, setIsSortModalOpen] = useState(false);

  const sponsors = event?.sponsors ?? [];
  const { statusMap } = useRankingStatusMap(event?.id || "", event?.sponsors);

  const tierOptions = useMemo(() => {
    const set = new Set<string>();
    for (const s of sponsors) {
      if (s.sponsorship_level_name) set.add(s.sponsorship_level_name);
      else if (s.sponsorship_level?.name) set.add(s.sponsorship_level.name);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b)).map(t => ({
      value: t,
      label: t,
    }));
  }, [sponsors]);

  const statusOptions = [
    { value: "active", label: "Active" },
    { value: "inactive", label: "Inactive" },
    { value: "other", label: "Other" },
  ];

  const sortOptions = [
    { value: "tier", label: "Sponsorship Level" },
    { value: "name", label: "Name" },
  ];

  const filtered = useMemo(() => {
    const q = normalize(search);

    let list = sponsors.filter((s) => {
      // search
      if (q) {
        const hay = [
          companyName(s),
          companyType(s),
          s.sponsorship_level_name,
          s.sponsorship_level?.name,
          s.sponsorship_level?.code,
          s.status,
        ]
          .filter(Boolean)
          .map((x) => normalize(String(x)))
          .join(" ");
        if (!hay.includes(q)) return false;
      }

      // status filter
      if (status !== "all") {
        const b = statusBucket(s.status);
        if (b !== status) return false;
      }

      // tier filter
      if (tier) {
        const t = tierLabel(s);
        if (t !== tier) return false;
      }

      return true;
    });

    // sort
    list.sort((a, b) => {
      if (sortBy === "name") {
        return companyName(a).toLowerCase().localeCompare(companyName(b).toLowerCase());
      }
      // tier: higher priority first, then name
      const ap = tierPriority(a);
      const bp = tierPriority(b);
      if (bp !== ap) return bp - ap;
      return companyName(a).toLowerCase().localeCompare(companyName(b).toLowerCase());
    });

    return list;
  }, [sponsors, search, status, tier, sortBy]);

  const counts = useMemo(() => {
    const total = sponsors.length;
    const shown = filtered.length;
    const activeCount = sponsors.filter((s) => statusBucket(s.status) === "active").length;
    return { total, shown, activeCount };
  }, [sponsors, filtered]);


  if (loading) return <div className="text-sm text-gray-500">Loading sponsors…</div>;

  if (error) {
    return (
      <div className="rounded-xl border bg-white p-6">
        <div className="text-sm text-red-600">{error}</div>
        <button className="mt-3 underline text-sm" onClick={reloadEvent}>
          Retry
        </button>
      </div>
    );
  }

  if (!event) return <div className="text-sm text-gray-500">No event data.</div>;

  return (
    <div className="bg-white">
      <h4 className="text-2xl font-semibold text-gray-900 mb-2">Sponsors</h4>
      <p className="text-xs sm:text-sm text-gray-600 mb-6">Active: {counts.activeCount}</p>
      {/* Showing: {counts.shown} of {counts.total}{"\u00A0\u00A0|\u00A0\u00A0"} */}

      {/* Controls */}
      <div className="mt-4 gap-3 lg:gap-6 w-full flex flex-col lg:flex-row">
        {/* Search */}
        <div className="w-full lg:w-1/2">
          <SearchInput
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search sponsors"
          />
        </div>

        {/* Mobile Filter/Sort Buttons */}
        <div className="flex gap-3 lg:hidden justify-end">
          <SortButton
            onClick={() => setIsSortModalOpen(true)}
            active={sortBy !== "tier"}
          />
        </div>

        {/* Desktop Filters Row */}
        <div className="hidden lg:flex gap-3 lg:flex-row lg:items-center lg:justify-end flex-1">
          <SortSelect
            options={sortOptions}
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as SortKey)}
          />
        </div>
      </div>

      {/* Mobile Filter Modal */}
      <FilterModal
        isOpen={isFilterModalOpen}
        onClose={() => setIsFilterModalOpen(false)}
        title="Filter Sponsors"
      >
        <div className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">
              Status
            </label>
            <FilterSelect
              options={statusOptions}
              value={status === "all" ? "" : status}
              onChange={(e) => setStatus(e.target.value === "" ? "all" : (e.target.value as StatusFilter))}
              placeholder="All Status"
            />
          </div>

          <button
            onClick={() => {
              setTier("");
              setStatus("all");
              setIsFilterModalOpen(false);
            }}
            className="w-full mt-4 px-4 py-2 text-sm text-gray-600 hover:text-gray-900"
          >
            Clear Filters
          </button>
        </div>
      </FilterModal>

      {/* Mobile Sort Modal */}
      <FilterModal
        isOpen={isSortModalOpen}
        onClose={() => setIsSortModalOpen(false)}
        title="Sort Sponsors"
      >
        <div className="space-y-2">
          {sortOptions.map((option) => (
            <button
              key={option.value}
              onClick={() => {
                setSortBy(option.value as SortKey);
                setIsSortModalOpen(false);
              }}
              className={`w-full text-left px-4 py-3 rounded-md border transition-colors ${
                sortBy === option.value
                  ? "border-primary bg-primary-light"
                  : "border-gray-200 hover:border-gray-300"
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="text-sm font-medium">{option.label}</span>
                {sortBy === option.value && (
                  <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
                    <path
                      d="M13.3334 4L6.00002 11.3333L2.66669 8"
                      stroke="currentColor"
                      className="text-primary"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                )}
              </div>
            </button>
          ))}
        </div>
      </FilterModal>

      {/* List */}
      <div className="mt-5 space-y-3">
        {filtered.map((s) => {
          const company = s.sponsor_company?.company;
          const name = company?.name || "—";
          const st = statusBadge(s.status);
          const tierText = tierLabel(s);
          const trackText = sponsorTrackLabel(s);
          const tierColor = getTierBadgeColor(tierText);
          const tierBadgeClasses = getTierBadgeClasses(tierColor);

          // Get ranking status from hook (if available)
          const rankingStatus = statusMap[s.id];
          const isRankingSubmitted = rankingStatus === "submitted";
          
          // Payment status comes directly from backend boolean field.
          const sAny = s as any;
          const isPaid = sAny.is_paid_in_full === true;

          return (
            <div
              key={s.id}
              className="card-container py-3 px-4 flex flex-col gap-3 min-[1120px]:flex-row min-[1120px]:items-center min-[1120px]:justify-between"
            >
              {/* Left: title + tier badge + track */}
              <div className="flex flex-col gap-1 min-w-0 flex-1">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="font-semibold text-sm sm:text-base text-gray-900 truncate">
                    {name}
                  </div>
                  <span className={`inline-flex items-center gap-2 rounded-full px-2 py-1 text-xs flex-shrink-0 ${tierBadgeClasses}`}>
                    <TrophyIcon />
                    {tierText}
                  </span>
                </div>
                <div className="text-xs sm:text-sm text-gray-600 truncate">
                  {trackText}
                </div>
              </div>

              {/* Right: Paid, Ranking submitted, actions */}
              <div className="flex w-full min-w-0 flex-col min-[1120px]:w-auto min-[1120px]:flex-row min-[1120px]:items-center gap-3 min-[1120px]:justify-end">
                <div className="text-left min-[1120px]:text-right text-xs sm:text-sm text-gray-600 space-y-1">
                  <div className="flex items-center gap-1.5 min-[1120px]:justify-end">
                    <span className="inline-flex h-4 w-4 items-center justify-center">
                      {isPaid ? <CheckIconSmall /> : <XIcon />}
                    </span>
                    <span>Paid</span>
                  </div>
                  {!isDinner ? (
                    <div className="flex items-center gap-1.5 min-[1120px]:justify-end">
                      <span className="inline-flex h-4 w-4 items-center justify-center">
                        {isRankingSubmitted ? <CheckIconSmall /> : <XIcon />}
                      </span>
                      <span>Ranking submitted</span>
                    </div>
                  ) : null}
                </div>
                {!isDinner ? (
                  <div className="flex w-full min-[600px]:w-auto min-[1120px]:w-auto flex-col min-[600px]:flex-row min-[1120px]:flex-row items-center justify-center min-[600px]:justify-start gap-2">
                    <button
                      className="btn-secondary w-auto whitespace-nowrap text-xs sm:text-sm px-3 sm:px-6 py-2 sm:py-3"
                      onClick={() => {
                        setSlotModalSponsorId(s.id);
                        setSlotModalTitle(`Manage Slots: ${name}`);
                        setSlotModalOpen(true);
                      }}
                    >
                      Manage Slots
                    </button>
                    <Link
                      href={`/admin/events/${event?.id}/rankings/${s.id}`}
                      className="btn-primary w-auto text-xs sm:text-sm px-3 sm:px-6 py-2 sm:py-3 whitespace-nowrap inline-block text-center"
                    >
                      Rank Delegates
                    </Link>
                  </div>
                ) : null}
              </div>
            </div>
          );
        })}

        {filtered.length === 0 && (
          <div className="card-container p-6 text-sm text-gray-500 text-center">
            No sponsors match your filters.
          </div>
        )}
      </div>

      {!isDinner && slotModalSponsorId && event && (() => {
        const sponsor = event.sponsors.find((s) => s.id === slotModalSponsorId);
        return sponsor ? (
          <SlotBlocksModal
            open={slotModalOpen}
            onClose={() => {
              setSlotModalOpen(false);
              setSlotModalSponsorId(null);
            }}
            mode="sponsor"
            eventId={event.id}
            entityId={slotModalSponsorId}
            title={slotModalTitle}
            sponsor={sponsor}
          />
        ) : null;
      })()}
    </div>
  );
}
