"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { EventDelegate, useEventData } from "../EventDataContext";
import { ListControlsProvider, useListControlsContext } from "../../../lib/components/ListControls/ListControlsContext";
import { ListControls } from "../../../lib/components/ListControls/ListControls";
import { normalize, searchInFields } from "../../../lib/utils/list";
import { FilterSelect } from "../../../lib/components/FilterSelect/FilterSelect";
import SlotBlocksModal from "../../../events/[eventId]/components/SlotBlocksModal";

type SortKey = "name" | "status";

function fullName(d: EventDelegate) {
  return `${d.first_name ?? ""} ${d.last_name ?? ""}`.trim();
}

function initials(d: EventDelegate) {
  const a = (d.first_name || "").trim()[0] || "";
  const b = (d.last_name || "").trim()[0] || "";
  const s = (a + b).toUpperCase();
  return s || "—";
}


function statusBucket(status: string): "confirmed" | "cancelled" | "other" {
  const s = normalize(status);
  if (s === "confirmed") return "confirmed";
  if (s === "cancelled" || s === "canceled") return "cancelled";
  return "other";
}


import { DollarIcon, UsersIcon } from "../../../lib/components/Icons";

function Avatar({ d }: { d: EventDelegate }) {
  const url = d.headshot_url || "";
  const name = fullName(d) || "Delegate";

  // If URL exists, render <img>. If it fails, we show initials fallback.
  // We’ll use a simple state to detect error.
  const [imgOk, setImgOk] = useState(Boolean(url));

  return (
    <div className="h-12 w-12 overflow-hidden rounded-full bg-gray-100 flex items-center justify-center ring-1 ring-gray-200">
      {url && imgOk ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={url}
          alt={name}
          className="h-full w-full object-cover"
          onError={() => setImgOk(false)}
        />
      ) : (
        <span className="text-xs font-semibold text-gray-700">{initials(d)}</span>
      )}
    </div>
  );
}

function DelegatesList() {
  const { event, loading, error, reloadEvent, eventId } = useEventData();
  const isDinner = event?.event_type?.toLowerCase() === "dinner";
  const { search, filter: track, sort: sortBy, setFilter: setTrack } = useListControlsContext();
  const [slotModalOpen, setSlotModalOpen] = useState(false);
  const [slotModalDelegateId, setSlotModalDelegateId] = useState<string | null>(null);
  const [slotModalTitle, setSlotModalTitle] = useState<string>("");
  
  const delegates = event?.delegates ?? [];

  // Get delegate data - use real fields if available, otherwise use mockup
  // TODO: change later to data from backend
  const getDelegateData = (delegate: EventDelegate) => {
    const d = delegate as any; // Type assertion to access potentially missing fields
    const naw = delegate.naw_information?.[0];
    const payload = naw?.payload ?? {};
    return {
      // Use real data if available, otherwise use mockup
      companyRevenue: d.company_revenue || payload.Members_Long__c || "$5B+", // TODO: change later to data from backend
      companySize: d.company_size || payload.Company_Size__c || "1,000-5,000", // TODO: change later to data from backend
      timeline: payload.Project_Timeline_Long__c || null,
      industries: d.industries && Array.isArray(d.industries) && d.industries.length > 0
        ? d.industries
        : [], // TODO: change later to data from backend
    };
  };

  // Extract unique tracks from delegates
  const trackOptions = useMemo(() => {
    const tracks = new Set<string>();
    delegates.forEach((d) => {
      const trackName = d.track?.name || "";
      if (trackName) tracks.add(trackName);
    });
    return Array.from(tracks)
      .sort((a, b) => a.localeCompare(b))
      .map((name) => ({
        value: name,
        label: name,
      }));
  }, [delegates]);

  const sortOptions = [
    { value: "name", label: "Name" },
    { value: "status", label: "Status" },
  ];

  const filtered = useMemo(() => {
    let list = delegates.filter((d) => {
      // Search
      if (!searchInFields(search, [
        fullName(d),
        d.email,
        d.title,
        d.company?.name,
        d.track?.name,
        d.conference_status,
      ])) {
        return false;
      }

      // Filter by track
      if (track) {
        const delegateTrack = d.track?.name || "";
        if (normalize(delegateTrack) !== normalize(track)) return false;
      }

      return true;
    });

    // Sort
    list.sort((a, b) => {
      if (sortBy === "name") {
        return fullName(a).toLowerCase().localeCompare(fullName(b).toLowerCase());
      }
      // Sort by status: confirmed first, then others
      const aStatus = statusBucket(a.conference_status);
      const bStatus = statusBucket(b.conference_status);
      if (aStatus === "confirmed" && bStatus !== "confirmed") return -1;
      if (aStatus !== "confirmed" && bStatus === "confirmed") return 1;
      return fullName(a).toLowerCase().localeCompare(fullName(b).toLowerCase());
    });

    return list;
  }, [delegates, search, track, sortBy]);

  const counts = useMemo(() => {
    const total = delegates.length;
    const shown = filtered.length;
    const confirmed = delegates.filter((d) => statusBucket(d.conference_status) === "confirmed").length;
    const cancelled = delegates.filter((d) => statusBucket(d.conference_status) === "cancelled").length;
    return { total, shown, confirmed, cancelled };
  }, [delegates, filtered]);

  if (loading) return <div className="text-sm text-gray-500">Loading delegates…</div>;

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

  const handleManageSlots = (delegate: EventDelegate) => {
    setSlotModalDelegateId(delegate.conference_delegate_id);
    setSlotModalTitle(`Manage Slots: ${fullName(delegate)}`);
    setSlotModalOpen(true);
  };

  const filterModalContent = trackOptions.length > 0 ? (
    <div className="space-y-4">
      <div>
        <label className="block text-sm font-medium text-gray-700 mb-2">
          Track
        </label>
        <FilterSelect
          options={trackOptions}
          value={track}
          onChange={(e) => setTrack(e.target.value)}
          placeholder="All Tracks"
        />
      </div>
    </div>
  ) : null;

  return (
    <div className="bg-white">
      <ListControls
        searchPlaceholder="Search delegates"
        searchWidth="half"
        filterOptions={trackOptions}
        filterLabel="Filter By:"
        filterPlaceholder="All Tracks"
        filterModalTitle="Filter Delegates"
        filterModalContent={filterModalContent}
        onClearFilters={() => setTrack("")}
        sortOptions={sortOptions}
      />

      {/* List */}
      <div className="mt-5 space-y-3">
        {filtered.map((d) => {
          return (
            <div key={d.id} className="card-container py-3 px-4 flex flex-col gap-3 min-[1120px]:flex-row min-[1120px]:items-center min-[1120px]:justify-between">
              {/* Left: avatar + identity */}
              <div className="flex items-start min-[1120px]:items-center gap-3 min-[1120px]:gap-4 min-w-0 flex-1">
                <Avatar d={d} />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 min-w-0">
                    <div className="truncate font-semibold text-sm min-[1120px]:text-base text-gray-900">
                      {fullName(d) || "—"}
                    </div>
                  </div>

                  <div className="mt-1 text-xs min-[1120px]:text-sm text-gray-600 truncate">
                    {d.company?.name || "—"}
                    {d.title ? "\u00A0\u00A0|\u00A0\u00A0" : ""}
                    {d.title ? <span className="font-semibold">{d.title}</span> : ""}
                  </div>
                  
                  {/* Labels - show below on mobile only */}
                  <div className="flex items-center gap-1.5 flex-wrap mt-2 min-[1120px]:hidden">
                    {/* Green labels with icons */}
                    {(() => {
                      const delegateData = getDelegateData(d);
                      return (
                        <>
                          {delegateData.companyRevenue && (
                            <span className="inline-flex items-center gap-1 badge-green-small">
                              <DollarIcon />
                              {delegateData.companyRevenue}
                            </span>
                          )}
                          {delegateData.companySize && (
                            <span className="inline-flex items-center gap-1 badge-green-small max-w-[150px] min-w-0">
                              <UsersIcon />
                              <span className="truncate">{delegateData.companySize}</span>
                            </span>
                          )}
                        </>
                      );
                    })()}
                    
                    {/* Timeline label */}
                    {(() => {
                      const delegateData = getDelegateData(d);
                      const timelineRaw = (delegateData.timeline || "").trim();
                      const timelineShort = timelineRaw.length > 20 ? `${timelineRaw.slice(0, 20)}..` : timelineRaw;
                      
                      return (
                        <>
                          {timelineShort ? (
                            <span className="inline-flex items-center gap-1 badge-green-small">
                              {timelineShort}
                            </span>
                          ) : null}
                        </>
                      );
                    })()}
                  </div>
                </div>
              </div>
              
              {/* Right side: Labels (desktop) + Buttons */}
              <div className="flex flex-col min-[1120px]:flex-row items-start min-[1120px]:items-center gap-3 flex-shrink-0">
                {/* Labels - show on right side on desktop */}
                <div className="hidden min-[1120px]:flex items-center gap-1.5 flex-wrap">
                  {/* Green labels with icons */}
                  {(() => {
                    const delegateData = getDelegateData(d);
                    return (
                      <>
                        {delegateData.companyRevenue && (
                          <span className="inline-flex items-center gap-1 badge-green-small">
                            <DollarIcon />
                            {delegateData.companyRevenue}
                          </span>
                        )}
                        {delegateData.companySize && (
                          <span className="inline-flex items-center gap-1 badge-green-small max-w-[150px] min-w-0">
                            <UsersIcon />
                            <span className="truncate">{delegateData.companySize}</span>
                          </span>
                        )}
                      </>
                    );
                  })()}
                  
                  {/* Timeline label */}
                  {(() => {
                    const delegateData = getDelegateData(d);
                    const timelineRaw = (delegateData.timeline || "").trim();
                    const timelineShort = timelineRaw.length > 20 ? `${timelineRaw.slice(0, 20)}..` : timelineRaw;
                    
                    return (
                      <>
                        {timelineShort ? (
                          <span className="inline-flex items-center gap-1 badge-green-small">
                            {timelineShort}
                          </span>
                        ) : null}
                      </>
                    );
                  })()}
                </div>
                
                {/* Buttons */}
                <div className="flex flex-col items-stretch gap-2 flex-shrink-0 min-[1120px]:items-end">
                  <Link
                    href={`/admin/events/${eventId}/delegates/${d.id}`}
                    className="btn-primary w-full min-[1120px]:w-[170px] justify-center text-center whitespace-nowrap text-xs min-[1120px]:text-sm px-3 min-[1120px]:px-6 py-2 min-[1120px]:py-3"
                  >
                    View Profile
                  </Link>
                  {!isDinner ? (
                    <button
                      type="button"
                      className="w-full min-[1120px]:w-[170px] rounded-full border border-primary text-primary bg-white hover:bg-gray-50 whitespace-nowrap text-xs min-[1120px]:text-sm px-3 min-[1120px]:px-6 py-2 min-[1120px]:py-3 font-semibold"
                      onClick={() => handleManageSlots(d)}
                    >
                      Manage Slots
                    </button>
                  ) : null}
                </div>
              </div>
            </div>
          );
        })}

        {filtered.length === 0 && (
          <div className="card-container p-6 text-sm text-gray-500 text-center">
            No delegates match your filters.
          </div>
        )}
      </div>

      {!isDinner && slotModalDelegateId && event && (() => {
        const delegate = event.delegates.find((d) => d.conference_delegate_id === slotModalDelegateId);
        return (
          <SlotBlocksModal
            open={slotModalOpen}
            onClose={() => {
              setSlotModalOpen(false);
              setSlotModalDelegateId(null);
            }}
            mode="delegate"
            eventId={event.id}
            entityId={slotModalDelegateId}
            title={slotModalTitle}
            delegate={delegate || null}
          />
        );
      })()}
    </div>
  );
}

export default function DelegatesClient() {
  return (
    <ListControlsProvider initialSort="name">
      <DelegatesList />
    </ListControlsProvider>
  );
}
