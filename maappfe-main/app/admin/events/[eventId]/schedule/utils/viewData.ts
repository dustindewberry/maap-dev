import type { TimeSlot } from "../types";
import type { StoredMeeting } from "./adapters";
import type { EventDelegate, EventSponsor } from "../../EventDataContext";

interface TableMeetingRow {
  meeting: StoredMeeting;
  delegateName: string;
  sponsorName: string;
  slot: TimeSlot | undefined;
  meetingStatus: string;
  rankUsed: number;
}

interface ListMeetingItem {
  id: string;
  timeSlotId: string;
  delegateId: string;
  sponsorId: string;
  slot: TimeSlot | undefined;
  time: string;
  timeRange: string;
  delegateName: string;
  sponsorName: string;
  meetingStatus: string;
  rankUsed: number;
  rightStatus: string;
}

export function prepareTableData(
  meetings: StoredMeeting[],
  timeSlots: TimeSlot[],
  delegates: EventDelegate[],
  sponsors: EventSponsor[],
  apiMeetings: any[] // Original API meetings for rank_used
): Map<string, TableMeetingRow[]> {
  const meetingsBySlot = new Map<string, TableMeetingRow[]>();

  meetings.forEach((meeting) => {
    const slot = timeSlots.find((s) => s.id === meeting.timeSlotId);
    const delegate = delegates.find((d) => d.id === meeting.delegateId);
    const sponsor = sponsors.find((s) => s.id === meeting.sponsorId);
    const apiMeeting = apiMeetings.find((m) => m.id === meeting.id);
    
    const meetingStatus = meeting.status || "draft";
    const rankUsed = apiMeeting?.rank_used ?? 0;

    const slotId = meeting.timeSlotId;
    if (!meetingsBySlot.has(slotId)) {
      meetingsBySlot.set(slotId, []);
    }
    
    meetingsBySlot.get(slotId)!.push({
      meeting,
      delegateName: delegate
        ? `${delegate.first_name ?? ""} ${delegate.last_name ?? ""}`.trim() || "—"
        : "Unknown",
      sponsorName: sponsor?.sponsor_company?.company?.name || "Unknown",
      slot,
      meetingStatus,
      rankUsed,
    });
  });

  return meetingsBySlot;
}

export function prepareListData(
  meetings: StoredMeeting[],
  timeSlots: TimeSlot[],
  delegates: EventDelegate[],
  sponsors: EventSponsor[],
  apiMeetings: any[],
  meetingDuration: number = 30
): ListMeetingItem[] {
  return meetings.map((meeting) => {
    const slot = timeSlots.find((s) => s.id === meeting.timeSlotId);
    const delegate = delegates.find((d) => d.id === meeting.delegateId);
    const sponsor = sponsors.find((s) => s.id === meeting.sponsorId);
    const apiMeeting = apiMeetings.find((m) => m.id === meeting.id);
    
    const meetingStatus = meeting.status || "draft";
    const rankUsed = apiMeeting?.rank_used ?? 0;
    const rightStatus = meeting.status === "confirmed" ? "Confirmed" : meeting.status === "cancelled" ? "Cancelled" : "Draft";
    
    // Calculate time range
    let timeRange = "";
    if (slot) {
      const endMinute = slot.minute + meetingDuration;
      const endHour = slot.hour + Math.floor(endMinute / 60);
      const finalMinute = endMinute % 60;
      
      const period = slot.hour >= 12 ? "PM" : "AM";
      const displayHour = slot.hour > 12 ? slot.hour - 12 : slot.hour === 0 ? 12 : slot.hour;
      const startTime = `${displayHour}:${slot.minute.toString().padStart(2, "0")} ${period}`;
      
      const endPeriod = endHour >= 12 ? "PM" : "AM";
      const endDisplayHour = endHour > 12 ? endHour - 12 : endHour === 0 ? 12 : endHour;
      const endTime = `${endDisplayHour}:${finalMinute.toString().padStart(2, "0")} ${endPeriod}`;
      
      timeRange = `${startTime} - ${endTime}`;
    }
    
    return {
      ...meeting,
      slot,
      time: slot?.time || meeting.time,
      timeRange,
      delegateName: delegate
        ? `${delegate.first_name ?? ""} ${delegate.last_name ?? ""}`.trim() || "—"
        : "Unknown",
      sponsorName: sponsor?.sponsor_company?.company?.name || "Unknown",
      meetingStatus,
      rankUsed,
      rightStatus,
    };
  });
}

export function filterTableData(
  meetingsBySlot: Map<string, TableMeetingRow[]>,
  search: string,
  filterDelegate: string,
  filterSponsor: string,
  filterSlot: string
): Map<string, TableMeetingRow[]> {
  if (!filterDelegate && !filterSponsor && !filterSlot && !search) {
    return meetingsBySlot;
  }

  const filtered = new Map<string, TableMeetingRow[]>();
  
  meetingsBySlot.forEach((slotMeetings, slotId) => {
    let filteredMeetings = slotMeetings;
    
    if (search) {
      const searchLower = search.toLowerCase();
      filteredMeetings = filteredMeetings.filter(
        (m) =>
          m.delegateName.toLowerCase().includes(searchLower) ||
          m.sponsorName.toLowerCase().includes(searchLower)
      );
    }
    
    if (filterDelegate) {
      filteredMeetings = filteredMeetings.filter((m) => m.meeting.delegateId === filterDelegate);
    }
    
    if (filterSponsor) {
      filteredMeetings = filteredMeetings.filter((m) => m.meeting.sponsorId === filterSponsor);
    }
    
    if (filterSlot) {
      filteredMeetings = filteredMeetings.filter((m) => m.meeting.timeSlotId === filterSlot);
    }
    
    if (filteredMeetings.length > 0) {
      filtered.set(slotId, filteredMeetings);
    }
  });

  return filtered;
}

export function filterListData(
  meetings: ListMeetingItem[],
  search: string,
  filterDelegate: string,
  filterSponsor: string,
  filterSlot: string
): ListMeetingItem[] {
  let filtered = meetings;

  if (search) {
    const searchLower = search.toLowerCase();
    filtered = filtered.filter(
      (m) =>
        m.delegateName.toLowerCase().includes(searchLower) ||
        m.sponsorName.toLowerCase().includes(searchLower) ||
        m.time.toLowerCase().includes(searchLower)
    );
  }

  if (filterDelegate) {
    filtered = filtered.filter((m) => m.delegateId === filterDelegate);
  }

  if (filterSponsor) {
    filtered = filtered.filter((m) => m.sponsorId === filterSponsor);
  }

  if (filterSlot) {
    filtered = filtered.filter((m) => m.timeSlotId === filterSlot);
  }

  return filtered;
}
