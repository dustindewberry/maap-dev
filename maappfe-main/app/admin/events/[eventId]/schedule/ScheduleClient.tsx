"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { apiFetch } from "@/lib/apiFetch";
import { useEventData } from "../EventDataContext";
import { useGenerateSchedule } from "../useGenerateSchedule";
import MeetingModal from "./MeetingModal";
import { ViewType } from "../../../lib/components/ViewSwitcher/ViewSwitcher";
import { ScheduleHeader } from "./components/ScheduleHeader";
import { ScheduleFilters } from "./components/ScheduleFilters";
import { ScheduleCellsView } from "./components/ScheduleCellsView";
import { ScheduleTableView } from "./components/ScheduleTableView";
import { ScheduleListView } from "./components/ScheduleListView";
import { ScheduleEmptyState } from "./components/ScheduleEmptyState";
import { ScheduleDayNavigator } from "./components/ScheduleDayNavigator";
import { useScheduleData } from "./hooks/useScheduleData";
import { useScheduleFilters } from "./hooks/useScheduleFilters";
import { prepareTableData, prepareListData, filterTableData, filterListData } from "./utils/viewData";
import { apiSlotToTimeSlot, apiMeetingToStoredMeeting } from "./utils/adapters";
import type { ViewMode } from "./types";
import type { StoredMeeting } from "./utils/adapters";

type ScheduleRun = {
  id: string;
  status: "generated" | "confirmed" | "failed";
  generated_at: string;
  generated_by: string | null;
  parameters: {
    total_ranked_preferences: number;
    generated_meetings: number;
    active_slots: number;
  };
};

type ApiSlot = {
  id: string;
  slot_index: number;
  starts_at: string;
  ends_at: string;
  is_active: boolean;
  slot_type?: "standard" | "manual_override";
  is_generation_eligible?: boolean;
};

type ApiMeeting = {
  id: string;
  schedule_run: string | null;
  slot: ApiSlot;
  delegate: string;
  delegate_name: string;
  conference_sponsorship: string;
  sponsor_company_name: string;
  source: "generated" | "manual";
  status: "draft" | "confirmed" | "cancelled";
  rank_used: number | null;
  sponsor_level_priority_used: number | null;
  created_at: string;
  updated_at: string;
};

type ConflictCheckMeeting = {
  id: string;
  slot: { id: string };
  delegate: string;
  conference_sponsorship: string;
  status: "draft" | "confirmed" | "cancelled";
};

type ApiSlotBlock = {
  slot?: string | { id?: string | null } | null;
  conference_delegate?: string | null;
  conference_sponsorship?: string | null;
};

function getErrorMessage(error: unknown, fallback: string) {
  return error instanceof Error ? error.message : fallback;
}

export default function ScheduleClient({ eventId }: { eventId: string }) {
  const { event, loading: eventLoading, error: eventError, reloadEvent } = useEventData();
  const timezone = event?.timezone || "UTC";

  const [scheduleRun, setScheduleRun] = useState<ScheduleRun | null>(null);
  const [apiMeetings, setApiMeetings] = useState<ApiMeeting[]>([]);
  const [apiSlots, setApiSlots] = useState<ApiSlot[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);

  // UI state
  const [viewMode, setViewMode] = useState<ViewMode>("delegates");
  const [viewType, setViewType] = useState<ViewType>("cells");

  // Filter states
  const [search, setSearch] = useState("");
  const [filterDelegate, setFilterDelegate] = useState("");
  const [filterSponsor, setFilterSponsor] = useState("");
  const [filterSlot, setFilterSlot] = useState("");

  // Modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [modalMeeting, setModalMeeting] = useState<ApiMeeting | null>(null);
  const [modalSlotId, setModalSlotId] = useState<string | undefined>(undefined);
  const [modalDelegateId, setModalDelegateId] = useState<string | undefined>(undefined);
  const [modalSponsorshipId, setModalSponsorshipId] = useState<string | undefined>(undefined);

  // Blocked slots (from SlotBlocksModal - will be integrated later)
  const [blockedSlots, setBlockedSlots] = useState<Array<{ participantId: string; timeSlotId: string }>>([]);

  const mapBlockedSlots = useCallback(
    (
      delegateBlocks: ApiSlotBlock[],
      sponsorBlocks: ApiSlotBlock[]
    ): Array<{ participantId: string; timeSlotId: string }> => {
      const entries: Array<{ participantId: string; timeSlotId: string }> = [];
      const delegates = event?.delegates ?? [];
      const sponsors = event?.sponsors ?? [];

      const delegateByConferenceId = new Map(
        delegates
          .filter((d) => Boolean(d.conference_delegate_id))
          .map((d) => [d.conference_delegate_id, d.id] as const)
      );
      const delegateIds = new Set(delegates.map((d) => d.id));
      const sponsorIds = new Set(sponsors.map((s) => s.id));

      const resolveSlotId = (block: ApiSlotBlock): string => {
        if (typeof block.slot === "string") return block.slot;
        if (block.slot && typeof block.slot === "object" && typeof block.slot.id === "string") {
          return block.slot.id;
        }
        return "";
      };

      for (const block of delegateBlocks) {
        const slotId = resolveSlotId(block);
        const conferenceDelegateId = (block.conference_delegate || "").trim();
        if (!slotId || !conferenceDelegateId) continue;

        // Block APIs usually use conference_delegate IDs; map to schedule participant IDs (delegate.id).
        const participantId =
          delegateByConferenceId.get(conferenceDelegateId) ||
          (delegateIds.has(conferenceDelegateId) ? conferenceDelegateId : "");
        if (!participantId) continue;

        entries.push({ participantId, timeSlotId: slotId });
      }

      for (const block of sponsorBlocks) {
        const slotId = resolveSlotId(block);
        const sponsorshipId = (block.conference_sponsorship || "").trim();
        if (!slotId || !sponsorshipId || !sponsorIds.has(sponsorshipId)) continue;
        entries.push({ participantId: sponsorshipId, timeSlotId: slotId });
      }

      return entries;
    },
    [event]
  );

  const loadSchedule = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch(`/api/events/${eventId}/schedule`);
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data?.detail || "Failed to load schedule");
      }

      const data = await res.json();
      setScheduleRun(data?.schedule_run ?? null);
      setApiMeetings(Array.isArray(data?.meetings) ? data.meetings : []);

      const [slotsRes, delegateBlocksRes, sponsorBlocksRes] = await Promise.all([
        apiFetch(`/api/events/${eventId}/slots?two_day_time_option=option_1`),
        apiFetch(`/api/delegate-slot-blocks?conference_id=${eventId}`),
        apiFetch(`/api/sponsor-slot-blocks?conference_id=${eventId}`),
      ]);

      if (slotsRes.ok) {
        const slotsData = await slotsRes.json().catch(() => ({}));
        const slotList: ApiSlot[] = Array.isArray(slotsData)
          ? slotsData
          : slotsData?.slots ?? slotsData?.results ?? [];
        setApiSlots(slotList);
      }

      const delegateBlocksData = delegateBlocksRes.ok
        ? await delegateBlocksRes.json().catch(() => [])
        : [];
      const sponsorBlocksData = sponsorBlocksRes.ok
        ? await sponsorBlocksRes.json().catch(() => [])
        : [];

      const delegateBlocks: ApiSlotBlock[] = Array.isArray(delegateBlocksData)
        ? delegateBlocksData
        : delegateBlocksData?.results ?? [];
      const sponsorBlocks: ApiSlotBlock[] = Array.isArray(sponsorBlocksData)
        ? sponsorBlocksData
        : sponsorBlocksData?.results ?? [];

      setBlockedSlots(mapBlockedSlots(delegateBlocks, sponsorBlocks));
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Error loading schedule");
    } finally {
      setLoading(false);
    }
  }, [eventId, mapBlockedSlots]);

  const onScheduleGenerated = useCallback(async () => {
    await reloadEvent();
    await loadSchedule();
  }, [reloadEvent, loadSchedule]);

  const { generating, canGenerate, onGenerateSchedule } = useGenerateSchedule({
    eventId,
    sponsors: event?.sponsors,
    eventStatus: event?.status,
    onGenerateSuccess: onScheduleGenerated,
  });

  useEffect(() => {
    loadSchedule();
  }, [loadSchedule]);

  // Convert API slots to TimeSlot format
  const timeSlots = useMemo(() => {
    return apiSlots
      .filter((s) => s.is_active)
      .map((s) => apiSlotToTimeSlot(s, timezone))
      .sort((a, b) => {
        return a.sortKey - b.sortKey;
      });
  }, [apiSlots, timezone]);

  const eventDays = useMemo(() => {
    const days = [...new Set(timeSlots.map((s) => s.date))];
    days.sort();
    return days;
  }, [timeSlots]);

  const [selectedDay, setSelectedDay] = useState<string | null>(null);

  useEffect(() => {
    if (eventDays.length === 0) {
      setSelectedDay(null);
      return;
    }
    setSelectedDay((prev) => (prev && eventDays.includes(prev) ? prev : eventDays[0]));
  }, [eventDays]);

  const resolvedDay = useMemo(() => {
    if (eventDays.length === 0) return null;
    if (selectedDay && eventDays.includes(selectedDay)) return selectedDay;
    return eventDays[0];
  }, [eventDays, selectedDay]);

  const visibleTimeSlots = useMemo(() => {
    if (!resolvedDay) return [];
    return timeSlots.filter((s) => s.date === resolvedDay);
  }, [timeSlots, resolvedDay]);

  // Convert API meetings to StoredMeeting format
  const storedMeetings = useMemo(() => {
    const delegateByConferenceId = new Map(
      (event?.delegates ?? [])
        .filter((d) => Boolean(d.conference_delegate_id))
        .map((d) => [d.conference_delegate_id, d.id] as const)
    );
    const delegateIds = new Set((event?.delegates ?? []).map((d) => d.id));

    return apiMeetings.map((m) => {
      const timeSlot = timeSlots.find((ts) => ts.id === m.slot.id);
      if (!timeSlot) return null;

      const normalizedDelegateId =
        delegateByConferenceId.get(m.delegate) ||
        (delegateIds.has(m.delegate) ? m.delegate : m.delegate);

      return {
        ...apiMeetingToStoredMeeting(m, timeSlot),
        delegateId: normalizedDelegateId,
      };
    }).filter((m): m is StoredMeeting => m !== null);
  }, [apiMeetings, timeSlots, event]);

  // Calculate stats
  const stats = useMemo(() => {
    return {
      generatedDate: scheduleRun?.generated_at ? new Date(scheduleRun.generated_at) : null,
      meetingsCount: apiMeetings.length,
      rankingPrefs: scheduleRun?.parameters.total_ranked_preferences ?? 0,
      activeSlots: scheduleRun?.parameters.active_slots ?? 0,
    };
  }, [scheduleRun, apiMeetings]);

  const conflictedMeetingIds = useMemo(() => {
    const byDelegate = new Map<string, number>();
    const bySponsor = new Map<string, number>();

    for (const m of apiMeetings) {
      if (m.status === "cancelled") continue;
      const delegateKey = `${m.slot.id}:${m.delegate}`;
      const sponsorKey = `${m.slot.id}:${m.conference_sponsorship}`;
      byDelegate.set(delegateKey, (byDelegate.get(delegateKey) ?? 0) + 1);
      bySponsor.set(sponsorKey, (bySponsor.get(sponsorKey) ?? 0) + 1);
    }

    const conflicts = new Set<string>();
    for (const m of apiMeetings) {
      if (m.status === "cancelled") continue;
      const delegateKey = `${m.slot.id}:${m.delegate}`;
      const sponsorKey = `${m.slot.id}:${m.conference_sponsorship}`;
      if ((byDelegate.get(delegateKey) ?? 0) > 1 || (bySponsor.get(sponsorKey) ?? 0) > 1) {
        conflicts.add(m.id);
      }
    }

    return conflicts;
  }, [apiMeetings]);

  // Use hooks for data and filters
  const { participants, isSlotBlocked, getMeetingAtSlot } = useScheduleData({
    event: event ? { delegates: event.delegates, sponsors: event.sponsors } : null,
    viewMode,
    meetings: storedMeetings,
    blockedSlots,
    timeSlots: visibleTimeSlots,
    search,
    filterDelegate,
    filterSponsor,
    filterSlot,
  });

  const { delegateOptions, sponsorOptions, slotOptions } = useScheduleFilters({
    event: event ? { delegates: event.delegates, sponsors: event.sponsors } : null,
    timeSlots: visibleTimeSlots,
  });

  // Prepare view data
  const tableData = useMemo(() => {
    if (!event || visibleTimeSlots.length === 0) return new Map();
    const data = prepareTableData(
      storedMeetings,
      visibleTimeSlots,
      event.delegates,
      event.sponsors,
      apiMeetings
    );
    return filterTableData(data, search, filterDelegate, filterSponsor, filterSlot);
  }, [storedMeetings, visibleTimeSlots, event, apiMeetings, search, filterDelegate, filterSponsor, filterSlot]);

  const listData = useMemo(() => {
    if (!event || visibleTimeSlots.length === 0) return [];
    const data = prepareListData(
      storedMeetings,
      visibleTimeSlots,
      event.delegates,
      event.sponsors,
      apiMeetings,
      30 // meeting duration - could come from settings
    );
    return filterListData(data, search, filterDelegate, filterSponsor, filterSlot);
  }, [storedMeetings, visibleTimeSlots, event, apiMeetings, search, filterDelegate, filterSponsor, filterSlot]);

  const handleSlotClick = (participantId: string, timeSlotId: string, time: string) => {
    void time;

    // If there's a meeting, open it for editing
    const meeting = getMeetingAtSlot(participantId, timeSlotId);
    if (meeting) {
      const apiMeeting = apiMeetings.find((m) => m.id === meeting.id);
      if (apiMeeting) {
        setModalMeeting(apiMeeting);
        setModalSlotId(undefined);
        setModalDelegateId(undefined);
        setModalSponsorshipId(undefined);
        setModalOpen(true);
      }
      return;
    }

    // If blocked, unblock it (TODO: integrate with SlotBlocksModal API)
    if (isSlotBlocked(participantId, timeSlotId)) {
      return;
    }

    // Otherwise, open modal to add meeting
    setModalMeeting(null);
    setModalSlotId(timeSlotId);

    if (viewMode === "sponsors") {
      setModalSponsorshipId(participantId);
      setModalDelegateId(undefined);
    } else {
      setModalDelegateId(participantId);
      setModalSponsorshipId(undefined);
    }

    setModalOpen(true);
  };

  async function handleExport() {
    setExporting(true);
    try {
      const res = await apiFetch(`/api/events/${eventId}/schedule-export`);
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data?.detail || "Failed to export schedule");
      }

      const blob = await res.blob();
      const disposition = res.headers.get("content-disposition");
      const filenameMatch = disposition?.match(/filename\*?=(?:UTF-8''|"?)([^\";]+)/i);
      const decodedFilename = filenameMatch?.[1] ? decodeURIComponent(filenameMatch[1].replace(/"/g, "")) : null;
      const filename = decodedFilename || `schedule-${eventId}.xlsx`;

      const downloadUrl = window.URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = downloadUrl;
      link.download = filename.endsWith(".xlsx") ? filename : `${filename}.xlsx`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(downloadUrl);
    } catch (error: unknown) {
      alert(getErrorMessage(error, "Error exporting schedule"));
    } finally {
      setExporting(false);
    }
  }

  const scheduleRunId = scheduleRun?.id ?? null;

  if (eventLoading || loading) return <div className="text-sm text-gray-500">Loading schedule…</div>;

  if (eventError || error) {
    return (
      <div className="rounded-xl border bg-white p-6">
        <div className="text-sm text-red-600">{eventError || error}</div>
        <button className="mt-3 underline text-sm" onClick={loadSchedule}>
          Retry
        </button>
      </div>
    );
  }

  if (!event) return <div className="text-sm text-gray-500">No event data.</div>;

  // Empty state - no schedule generated
  if (!scheduleRun && apiMeetings.length === 0) {
    return (
      <div className="bg-white">
        <ScheduleEmptyState
          canGenerate={canGenerate}
          generating={generating}
          onGenerate={onGenerateSchedule}
        />
      </div>
    );
  }

  return (
    <div className="bg-white">
      <ScheduleHeader
        stats={stats}
        timezone={timezone}
        viewMode={viewMode}
        onViewModeChange={setViewMode}
        viewType={viewType}
        onViewTypeChange={setViewType}
      />

      <ScheduleFilters
        search={search}
        onSearchChange={setSearch}
        delegateOptions={delegateOptions}
        sponsorOptions={sponsorOptions}
        slotOptions={slotOptions}
        filterDelegate={filterDelegate}
        filterSponsor={filterSponsor}
        filterSlot={filterSlot}
        onFilterDelegateChange={setFilterDelegate}
        onFilterSponsorChange={setFilterSponsor}
        onFilterSlotChange={setFilterSlot}
        exporting={exporting}
        onExport={handleExport}
      />

      <ScheduleDayNavigator days={eventDays} selectedDay={resolvedDay} onSelectDay={setSelectedDay} />

      {/* View Content */}
      {viewType === "cells" && (
        <ScheduleCellsView
          timeSlots={visibleTimeSlots}
          participants={participants}
          viewMode={viewMode}
          event={event}
          blockedSlots={blockedSlots}
          meetings={storedMeetings}
          isSlotBlocked={isSlotBlocked}
          getMeetingAtSlot={getMeetingAtSlot}
          onSlotClick={handleSlotClick}
          meetingDuration={30}
          conflictedMeetingIds={conflictedMeetingIds}
        />
      )}
      {viewType === "table" && (
        <ScheduleTableView
          meetingsBySlot={tableData}
          timeSlots={visibleTimeSlots}
          meetingDuration={30}
          conflictedMeetingIds={conflictedMeetingIds}
        />
      )}
      {viewType === "list" && (
        <ScheduleListView meetings={listData} timeSlots={visibleTimeSlots} />
      )}

      <MeetingModal
        open={modalOpen}
        onClose={() => {
          setModalOpen(false);
          setModalMeeting(null);
          setModalSlotId(undefined);
          setModalDelegateId(undefined);
          setModalSponsorshipId(undefined);
        }}
        eventId={eventId}
        meeting={modalMeeting}
        scheduleRunId={scheduleRunId}
        initialSlotId={modalSlotId}
        initialDelegateId={modalDelegateId}
        initialSponsorshipId={modalSponsorshipId}
        onChanged={loadSchedule}
        existingMeetings={apiMeetings as ConflictCheckMeeting[]}
      />
    </div>
  );
}
