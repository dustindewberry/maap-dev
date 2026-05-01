"use client";

import { useState, useMemo, useEffect } from "react";
import { useEventData } from "../EventDataContext";
import { useToast } from "../../../lib/hooks/useToast";
import { ToastContainer } from "../../../lib/components/Toast/Toast";
import { SetEventScheduleModal, type ScheduleConfig } from "../../../lib/components/SetEventScheduleModal/SetEventScheduleModal";
import { AddMeetingModal, type NewMeeting } from "../../../lib/components/AddMeetingModal/AddMeetingModal";
import { ViewType } from "../../../lib/components/ViewSwitcher/ViewSwitcher";
import {
  getScheduleConfig,
  saveScheduleConfig,
  getMeetings,
  saveMeetings,
  addMeeting as saveMeeting,
  getBlockedSlots,
  saveBlockedSlots,
  addBlockedSlot as saveBlockedSlot,
  removeBlockedSlot as deleteBlockedSlot,
  type StoredMeeting,
  type StoredBlockedSlot,
} from "../../../lib/utils/scheduleStorage";
import { generateTimeSlots } from "./utils";
import { useScheduleData } from "./hooks/useScheduleData";
import { useScheduleFilters } from "./hooks/useScheduleFilters";
import { prepareTableData, prepareListData, filterTableData, filterListData } from "./utils/viewData";
import { ScheduleHeader } from "./components/ScheduleHeader";
import { ScheduleFilters } from "./components/ScheduleFilters";
import { ScheduleCellsView } from "./components/ScheduleCellsView";
import { ScheduleTableView } from "./components/ScheduleTableView";
import { ScheduleListView } from "./components/ScheduleListView";
import { ScheduleEmptyState } from "./components/ScheduleEmptyState";
import type { ViewMode } from "./types";

export default function ScheduleClient() {
  const { event, loading, error, reloadEvent } = useEventData();
  const [viewMode, setViewMode] = useState<ViewMode>("delegates");
  const [viewType, setViewType] = useState<ViewType>("cells");
  const [scheduleConfig, setScheduleConfig] = useState<ScheduleConfig | null>(null);
  const [isSetScheduleModalOpen, setIsSetScheduleModalOpen] = useState(false);
  const [isAddMeetingModalOpen, setIsAddMeetingModalOpen] = useState(false);
  const [selectedSlotForMeeting, setSelectedSlotForMeeting] = useState<{
    participantId: string;
    timeSlotId: string;
    time: string;
  } | null>(null);
  const [blockedSlots, setBlockedSlots] = useState<StoredBlockedSlot[]>([]);
  const [meetings, setMeetings] = useState<StoredMeeting[]>([]);
  const { toasts, showSaving, showSaved, showError, removeToast } = useToast();

  // Filter states
  const [search, setSearch] = useState("");
  const [filterDelegate, setFilterDelegate] = useState("");
  const [filterSponsor, setFilterSponsor] = useState("");
  const [filterSlot, setFilterSlot] = useState("");

  // TODO: change later to data from backend - Load from localStorage on mount
  useEffect(() => {
    if (!event) return;
    const config = getScheduleConfig(event.id);
    setScheduleConfig(config);
    
    const storedMeetings = getMeetings(event.id);
    setMeetings(storedMeetings);
    
    const storedBlocks = getBlockedSlots(event.id);
    setBlockedSlots(storedBlocks);
  }, [event]);

  const timeSlots = useMemo(() => {
    if (!scheduleConfig) return [];
    return generateTimeSlots(scheduleConfig);
  }, [scheduleConfig]);

  // Calculate stats
  const stats = useMemo(() => {
    if (!event || !scheduleConfig) {
      return {
        generatedDate: null,
        meetingsCount: 0,
        rankingPrefs: 0, // TODO: Get from event data
        activeSlots: 0,
      };
    }

    // Get generation date from first meeting or schedule config creation
    const firstMeeting = meetings[0];
    const generatedDate = firstMeeting?.createdAt
      ? new Date(firstMeeting.createdAt)
      : scheduleConfig
      ? new Date() // Use current date as fallback
      : null;

    // Calculate active slots: min(delegates, sponsors) * available time slots
    const availableSlots = timeSlots.length;
    const delegateCount = event.delegates.length;
    const sponsorCount = event.sponsors.length;
    const activeSlots = Math.min(delegateCount, sponsorCount) * availableSlots;

    return {
      generatedDate,
      meetingsCount: meetings.length,
      rankingPrefs: 0, // TODO: Get from event data when available
      activeSlots,
    };
  }, [event, scheduleConfig, meetings, timeSlots]);

  // Use hooks for data and filters
  const { participants, isSlotBlocked, getMeetingAtSlot } = useScheduleData({
    event,
    viewMode,
    meetings,
    blockedSlots,
    timeSlots,
    search,
    filterDelegate,
    filterSponsor,
    filterSlot,
  });

  const { delegateOptions, sponsorOptions, slotOptions } = useScheduleFilters({
    event,
    timeSlots,
  });

  const handleSlotClick = (participantId: string, timeSlotId: string, time: string) => {
    // If there's a meeting, show options to edit/delete
    const meeting = getMeetingAtSlot(participantId, timeSlotId);
    if (meeting) {
      // TODO: Show meeting details/delete modal
      return;
    }

    // If blocked, unblock it
    if (isSlotBlocked(participantId, timeSlotId)) {
      return;
    }

    // Otherwise, show option to block OR set meeting
    setSelectedSlotForMeeting({ participantId, timeSlotId, time });
    setIsAddMeetingModalOpen(true);
  };

  const handleSetSchedule = (config: ScheduleConfig) => {
    if (!event) return;
    // TODO: change later to data from backend
    saveScheduleConfig(event.id, config);
    setScheduleConfig(config);
    setIsSetScheduleModalOpen(false);
    showSaved();
  };

  const handleAddMeeting = (newMeeting: NewMeeting) => {
    if (!event) return;
    
    // Find the time slot to get formatted time
    const slot = timeSlots.find((s) => s.id === newMeeting.timeSlotId);
    const formattedTime = slot?.time || newMeeting.time;
    
    // TODO: change later to data from backend - Save to localStorage
    saveMeeting(event.id, {
      ...newMeeting,
      time: formattedTime,
      status: "scheduled",
    });

    // Update state
    const meeting: StoredMeeting = {
      ...newMeeting,
      time: formattedTime,
      id: `meeting-${Date.now()}-${Math.random().toString(36).substring(7)}`,
      status: "scheduled",
      createdAt: new Date().toISOString(),
    };
    setMeetings((prev) => [...prev, meeting]);
    
    setIsAddMeetingModalOpen(false);
    setSelectedSlotForMeeting(null);
    showSaved();
  };

  const handleBlockSlot = () => {
    if (!event || !selectedSlotForMeeting) return;
    
    const block: Omit<StoredBlockedSlot, "id" | "createdAt"> = {
      participantId: selectedSlotForMeeting.participantId,
      timeSlotId: selectedSlotForMeeting.timeSlotId,
    };
    
    // TODO: change later to data from backend
    saveBlockedSlot(event.id, block);
    
    const newBlock: StoredBlockedSlot = {
      ...block,
      id: `block-${Date.now()}-${Math.random().toString(36).substring(7)}`,
      createdAt: new Date().toISOString(),
    };
    setBlockedSlots((prev) => [...prev, newBlock]);
    
    setIsAddMeetingModalOpen(false);
    setSelectedSlotForMeeting(null);
    showSaved();
  };

  // Prepare view data - MUST be called before any early returns (Rules of Hooks)
  const tableData = useMemo(() => {
    if (!event || !scheduleConfig) return new Map();
    const data = prepareTableData(meetings, timeSlots, event);
    return filterTableData(data, search, filterDelegate, filterSponsor, filterSlot);
  }, [meetings, timeSlots, event, scheduleConfig, search, filterDelegate, filterSponsor, filterSlot]);

  const listData = useMemo(() => {
    if (!event || !scheduleConfig) return [];
    const data = prepareListData(meetings, timeSlots, event, scheduleConfig);
    return filterListData(data, search, filterDelegate, filterSponsor, filterSlot);
  }, [meetings, timeSlots, event, scheduleConfig, search, filterDelegate, filterSponsor, filterSlot]);

  // Early returns AFTER all hooks
  if (loading) return <div className="text-sm text-gray-500">Loading schedule…</div>;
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

  // Empty state - no schedule config
  if (!scheduleConfig) {
    return (
      <div className="bg-white">
        <ScheduleEmptyState onOpenModal={() => setIsSetScheduleModalOpen(true)} />
        <SetEventScheduleModal
          isOpen={isSetScheduleModalOpen}
          onClose={() => setIsSetScheduleModalOpen(false)}
          onSave={handleSetSchedule}
        />
      </div>
    );
  }

  return (
    <div className="bg-white">
      <ScheduleHeader
        stats={stats}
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
      />

      {/* View Content */}
      {viewType === "cells" && (
        <ScheduleCellsView
          timeSlots={timeSlots}
          participants={participants}
          viewMode={viewMode}
          event={event}
          scheduleConfig={scheduleConfig}
          blockedSlots={blockedSlots}
          meetings={meetings}
          isSlotBlocked={isSlotBlocked}
          getMeetingAtSlot={getMeetingAtSlot}
          onSlotClick={handleSlotClick}
        />
      )}
      {viewType === "table" && (
        <ScheduleTableView
          meetingsBySlot={tableData}
          timeSlots={timeSlots}
          scheduleConfig={scheduleConfig}
          event={event}
        />
      )}
      {viewType === "list" && (
        <ScheduleListView
          meetings={listData}
          timeSlots={timeSlots}
          event={event}
        />
      )}

      <SetEventScheduleModal
        isOpen={isSetScheduleModalOpen}
        onClose={() => setIsSetScheduleModalOpen(false)}
        onSave={handleSetSchedule}
        existingConfig={scheduleConfig}
      />

      <AddMeetingModal
        isOpen={isAddMeetingModalOpen}
        onClose={() => {
          setIsAddMeetingModalOpen(false);
          setSelectedSlotForMeeting(null);
        }}
        onSave={handleAddMeeting}
        onBlock={selectedSlotForMeeting ? handleBlockSlot : undefined}
        delegates={event.delegates}
        sponsors={event.sponsors}
        timeSlot={selectedSlotForMeeting?.timeSlotId || ""}
        timeSlotLabel={selectedSlotForMeeting?.time}
        participantId={selectedSlotForMeeting?.participantId}
        viewMode={viewMode}
      />

      <ToastContainer toasts={toasts} onRemove={removeToast} />
    </div>
  );
}
