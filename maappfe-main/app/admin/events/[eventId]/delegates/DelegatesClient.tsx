"use client";

import { useMemo, useState } from "react";
import { EventDelegate, useEventData } from "../EventDataContext";
import { ListControlsProvider, useListControlsContext } from "../../../lib/components/ListControls/ListControlsContext";
import { ListControls } from "../../../lib/components/ListControls/ListControls";
import { normalize, searchInFields } from "../../../lib/utils/list";
import { FilterSelect } from "../../../lib/components/FilterSelect/FilterSelect";
import SlotBlocksModal from "../components/SlotBlocksModal";
import Link from "next/link";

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
  // We'll use a simple state to detect error.
  const [imgOk, setImgOk] = useState(Boolean(url));

  return (
    <div className="h-12 w-12 overflow-hidden rounded-[4px] bg-gray-100 flex items-center justify-center ring-1 ring-gray-200">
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
    
    // Extract data from naw_information payload (same as in DelegateNawClient)
    const naw = delegate.naw_information?.[0];
    const payload = naw?.payload ?? {};
    
    // Get company revenue from payload
    const companyRevenue = payload.Members_Long__c || payload.Company_Revenue__c || d.company_revenue || null;
    
    // Get company size from payload (look for common fields)
    const companySize = payload.Company_Size__c || payload.Employees__c || d.company_size || null;
    
    // Get reports count (How many people report to you)
    const reportsCount = payload.Reports_Long__c || null;
    
    // Get who they report to
    const reportsTo = payload.Who_do_you_report_to__c || null;
    
    // Get total budget (next 12 months)
    const totalBudget = payload.Delegate_Total_Budget__c || null;
    
    // Timeline for implementation
    const timeline = payload.Project_Timeline_Long__c || null;
    
    // Get project description
    const projectDescription = payload.Project_Description_Long__c || null;
    
    // Get key dept objectives
    const deptObjectives = payload.Key_Dept_Objectives_Long__c || null;
    
    // Get industries - try multiple sources
    // Skip company_type as it's often "assembly" which is not a real industry
    let industries: string[] = [];
    if (d.industries && Array.isArray(d.industries) && d.industries.length > 0) {
      industries = d.industries;
    } else if (payload.Industry__c) {
      const industryValue = payload.Industry__c;
      industries = Array.isArray(industryValue) ? industryValue : [industryValue];
    } else if (payload.Industries__c) {
      const industriesValue = payload.Industries__c;
      industries = Array.isArray(industriesValue) ? industriesValue : [industriesValue];
    }
    // Filter out "assembly" if it somehow got in
    industries = industries.filter((ind) => ind && ind.toLowerCase() !== "assembly");
    
    return {
      companyRevenue: companyRevenue || null,
      companySize: companySize || null,
      industries: industries,
      timeline: timeline || null,
      reportsCount: reportsCount || null,
      reportsTo: reportsTo || null,
      totalBudget: totalBudget || null,
      projectDescription: projectDescription || null,
      deptObjectives: deptObjectives || null,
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
      <h4 className="text-2xl font-semibold text-gray-900 mb-2">Delegates</h4>
      <p className="text-xs sm:text-sm text-gray-600 mb-6">Confirmed: {counts.confirmed}{"\u00A0\u00A0|\u00A0\u00A0"}Cancelled: {counts.cancelled}</p>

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
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-semibold text-sm min-[1120px]:text-base text-gray-900">
                      {fullName(d) || "—"}
                    </div>
                  </div>
                  <div className="mt-1 text-xs min-[1120px]:text-sm text-gray-600 max-w-[430px] break-words">
                    {d.company?.name || "—"}
                    {d.title ? ", " : ""}
                    {d.title ? <span className="font-semibold">{d.title}</span> : ""}
                    {d.track?.name ? "\u00A0\u00A0|\u00A0\u00A0" : ""}
                    {d.track?.name || ""}
                  </div>
                  
                  {/* Labels - show below on mobile only */}
                  <div className="flex flex-col gap-3 mt-2 min-[1120px]:hidden">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      {(() => {
                        const delegateData = getDelegateData(d);
                        return (
                          <>
                            {delegateData.totalBudget && (
                              <span className="inline-flex items-center gap-1 badge-green-small">
                                <DollarIcon />
                                {delegateData.totalBudget}
                              </span>
                            )}
                            {delegateData.reportsCount && (
                              <span className="inline-flex items-center gap-1 badge-green-small max-w-[150px] min-w-0">
                                <UsersIcon />
                                <span className="truncate">{delegateData.reportsCount}</span>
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
                    
                    {/* Project Description and Key Dept Objectives */}
                    {(() => {
                      const delegateData = getDelegateData(d);
                      const projectDesc = delegateData.projectDescription || "";
                      const deptObj = delegateData.deptObjectives || "";
                      const projectDescTruncated = projectDesc.length > 100 ? projectDesc.substring(0, 100) + "..." : projectDesc;
                      const deptObjTruncated = deptObj.length > 100 ? deptObj.substring(0, 100) + "..." : deptObj;
                      
                      return (
                        <div className="flex flex-col gap-3 max-w-[420px]">
                          {projectDesc && (
                            <div className="text-xs min-[1120px]:text-sm text-gray-700">
                              <span className="font-semibold">Project Description: </span>
                              {projectDescTruncated}
                              {projectDesc.length > 100 && (
                                <Link
                                  href={`/admin/events/${eventId}/delegates/${d.id}`}
                                  className="font-semibold text-[#0D5EBF] ml-1"
                                >
                                  view more
                                </Link>
                              )}
                            </div>
                          )}
                          {deptObj && (
                            <div className="text-xs min-[1120px]:text-sm text-gray-700">
                              <span className="font-semibold">Key Dept Objectives: </span>
                              {deptObjTruncated}
                            </div>
                          )}
                        </div>
                      );
                    })()}
                  </div>
                </div>
              </div>
              
              {/* Right side: Labels (desktop) + Buttons */}
              <div className="flex w-full min-w-0 min-[1120px]:w-auto flex-col min-[1120px]:flex-row items-start min-[1120px]:items-center gap-3 flex-shrink-0">
                {/* Labels - show on right side on desktop */}
                <div className="hidden min-[1120px]:flex flex-col gap-3">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    {/* Green labels with icons */}
                    {(() => {
                      const delegateData = getDelegateData(d);
                      return (
                        <>
                          {delegateData.totalBudget && (
                            <span className="inline-flex items-center gap-1 badge-green-small">
                              <DollarIcon />
                              {delegateData.totalBudget}
                            </span>
                          )}
                          {delegateData.reportsCount && (
                            <span className="inline-flex items-center gap-1 badge-green-small max-w-[150px] min-w-0">
                              <UsersIcon />
                              <span className="truncate">{delegateData.reportsCount}</span>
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
                  
                  {/* Project Description and Key Dept Objectives */}
                  {(() => {
                    const delegateData = getDelegateData(d);
                    const projectDesc = delegateData.projectDescription || "";
                    const deptObj = delegateData.deptObjectives || "";
                    const projectDescTruncated = projectDesc.length > 100 ? projectDesc.substring(0, 100) + "..." : projectDesc;
                    const deptObjTruncated = deptObj.length > 100 ? deptObj.substring(0, 100) + "..." : deptObj;
                    
                    return (
                      <div className="flex flex-col gap-3 w-[420px]">
                        {projectDesc && (
                          <div className="text-xs min-[1120px]:text-sm text-gray-700">
                            <span className="font-semibold">Project Description: </span>
                            {projectDescTruncated}
                            {projectDesc.length > 100 && (
                              <Link
                                href={`/admin/events/${eventId}/delegates/${d.id}`}
                                className="font-semibold text-[#0D5EBF] ml-1"
                              >
                                view more
                              </Link>
                            )}
                          </div>
                        )}
                        {deptObj && (
                          <div className="text-xs min-[1120px]:text-sm text-gray-700">
                            <span className="font-semibold">Key Dept Objectives: </span>
                            {deptObjTruncated}
                          </div>
                        )}
                      </div>
                    );
                  })()}
                </div>
                
                {/* Buttons and contact info */}
                <div className="flex w-full min-w-0 flex-col items-stretch gap-2 flex-shrink-0 min-[1120px]:w-auto min-[1120px]:items-end">
                  <div className="flex w-full min-[1120px]:w-auto flex-col items-stretch gap-2 flex-shrink-0 min-[1120px]:items-end">
                    <Link
                      href={`/admin/events/${eventId}/delegates/${d.id}`}
                      className="btn-primary w-full min-[600px]:w-1/2 min-[1120px]:w-[170px] justify-center text-center whitespace-normal min-[1120px]:whitespace-nowrap text-xs min-[1120px]:text-sm px-3 min-[1120px]:px-6 py-2 min-[1120px]:py-3"
                    >
                      View Profile
                    </Link>
                    {!isDinner ? (
                      <button
                        type="button"
                        className="w-full min-[600px]:w-1/2 min-[1120px]:w-[170px] justify-center rounded-full border border-primary bg-white text-primary hover:bg-gray-50 whitespace-normal min-[1120px]:whitespace-nowrap text-xs min-[1120px]:text-sm px-3 min-[1120px]:px-6 py-2 min-[1120px]:py-3 font-semibold"
                        onClick={() => handleManageSlots(d)}
                      >
                        Manage Slots
                      </button>
                    ) : null}
                  </div>
                  {/* <div className="flex flex-col items-start gap-1 text-xs min-[1120px]:text-sm text-gray-700 min-[1120px]:items-end">
                    <div className="truncate">{d.email || "—"}</div>
                    <div className="truncate">{d.phone || "—"}</div>
                  </div> */}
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
