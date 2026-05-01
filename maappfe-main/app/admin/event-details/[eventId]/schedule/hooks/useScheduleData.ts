import { useMemo } from "react";
import type { ViewMode, Participant, TimeSlot } from "../types";
import type { StoredMeeting, StoredBlockedSlot } from "../../../../lib/utils/scheduleStorage";
import type { EventDto } from "../../EventDataContext";

interface UseScheduleDataProps {
  event: EventDto | null;
  viewMode: ViewMode;
  meetings: StoredMeeting[];
  blockedSlots: StoredBlockedSlot[];
  timeSlots: TimeSlot[];
  search: string;
  filterDelegate: string;
  filterSponsor: string;
  filterSlot: string;
}

export function useScheduleData({
  event,
  viewMode,
  meetings,
  blockedSlots,
  timeSlots,
  search,
  filterDelegate,
  filterSponsor,
  filterSlot,
}: UseScheduleDataProps) {
  // Get participants based on view mode
  const participants = useMemo(() => {
    if (!event) return [];
    
    let allParticipants: Participant[] = [];
    
    if (viewMode === "delegates") {
      allParticipants = event.delegates.map((d) => ({
        id: d.id,
        name: `${d.first_name} ${d.last_name}`.trim() || "—",
        email: d.email,
      }));
    } else {
      allParticipants = event.sponsors.map((s) => ({
        id: s.id,
        name: s.sponsor_company?.company?.name || "—",
        email: "", // TODO: Get from sponsor when available
      }));
    }

    // Apply filters
    let filtered = allParticipants;

    // Search filter
    if (search) {
      const searchLower = search.toLowerCase();
      filtered = filtered.filter(
        (p) =>
          p.name.toLowerCase().includes(searchLower) ||
          p.email.toLowerCase().includes(searchLower)
      );
    }

    // Delegate filter (works on both tabs)
    if (filterDelegate) {
      if (viewMode === "sponsors") {
        // In sponsor view: show sponsors that have meetings with the selected delegate
        const delegateMeetings = meetings.filter((m) => m.delegateId === filterDelegate);
        const sponsorIds = new Set(delegateMeetings.map((m) => m.sponsorId));
        filtered = filtered.filter((p) => sponsorIds.has(p.id));
      } else {
        // In delegate view: show only the selected delegate
        filtered = filtered.filter((p) => p.id === filterDelegate);
      }
    }

    // Sponsor filter (works on both tabs)
    if (filterSponsor) {
      if (viewMode === "delegates") {
        // In delegate view: show delegates that have meetings with the selected sponsor
        const sponsorMeetings = meetings.filter((m) => m.sponsorId === filterSponsor);
        const delegateIds = new Set(sponsorMeetings.map((m) => m.delegateId));
        filtered = filtered.filter((p) => delegateIds.has(p.id));
      } else {
        // In sponsor view: show only the selected sponsor
        filtered = filtered.filter((p) => p.id === filterSponsor);
      }
    }

    // Slot filter
    if (filterSlot) {
      const slotMeetings = meetings.filter((m) => m.timeSlotId === filterSlot);
      const participantIds = new Set(
        viewMode === "delegates"
          ? slotMeetings.map((m) => m.delegateId)
          : slotMeetings.map((m) => m.sponsorId)
      );
      filtered = filtered.filter((p) => participantIds.has(p.id));
    }

    return filtered;
  }, [event, viewMode, search, filterDelegate, filterSponsor, filterSlot, meetings]);

  const isSlotBlocked = (participantId: string, timeSlotId: string): boolean => {
    return blockedSlots.some(
      (block) => block.participantId === participantId && block.timeSlotId === timeSlotId
    );
  };

  const getMeetingAtSlot = (participantId: string, timeSlotId: string): StoredMeeting | undefined => {
    if (viewMode === "delegates") {
      return meetings.find((m) => m.delegateId === participantId && m.timeSlotId === timeSlotId);
    } else {
      return meetings.find((m) => m.sponsorId === participantId && m.timeSlotId === timeSlotId);
    }
  };

  return {
    participants,
    isSlotBlocked,
    getMeetingAtSlot,
  };
}
