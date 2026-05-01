import type { ScheduleConfig } from "../components/SetEventScheduleModal/SetEventScheduleModal";

export interface StoredMeeting {
  id: string;
  delegateId: string;
  sponsorId: string;
  timeSlotId: string;
  time: string;
  status?: "scheduled" | "confirmed" | "cancelled";
  createdAt: string;
}

export interface StoredBlockedSlot {
  id: string;
  participantId: string;
  timeSlotId: string;
  reason?: string;
  createdAt: string;
}

const STORAGE_KEYS = {
  scheduleConfig: (eventId: string) => `schedule_config_${eventId}`,
  meetings: (eventId: string) => `schedule_meetings_${eventId}`,
  blockedSlots: (eventId: string) => `schedule_blocks_${eventId}`,
};

export function getScheduleConfig(eventId: string): ScheduleConfig | null {
  if (typeof window === "undefined") return null;
  const stored = localStorage.getItem(STORAGE_KEYS.scheduleConfig(eventId));
  return stored ? JSON.parse(stored) : null;
}

export function saveScheduleConfig(eventId: string, config: ScheduleConfig): void {
  if (typeof window === "undefined") return;
  localStorage.setItem(STORAGE_KEYS.scheduleConfig(eventId), JSON.stringify(config));
}

export function getMeetings(eventId: string): StoredMeeting[] {
  if (typeof window === "undefined") return [];
  const stored = localStorage.getItem(STORAGE_KEYS.meetings(eventId));
  return stored ? JSON.parse(stored) : [];
}

export function saveMeetings(eventId: string, meetings: StoredMeeting[]): void {
  if (typeof window === "undefined") return;
  localStorage.setItem(STORAGE_KEYS.meetings(eventId), JSON.stringify(meetings));
}

export function addMeeting(eventId: string, meeting: Omit<StoredMeeting, "id" | "createdAt">): void {
  const meetings = getMeetings(eventId);
  const newMeeting: StoredMeeting = {
    ...meeting,
    id: `meeting-${Date.now()}-${Math.random().toString(36).substring(7)}`,
    createdAt: new Date().toISOString(),
  };
  saveMeetings(eventId, [...meetings, newMeeting]);
}

export function getBlockedSlots(eventId: string): StoredBlockedSlot[] {
  if (typeof window === "undefined") return [];
  const stored = localStorage.getItem(STORAGE_KEYS.blockedSlots(eventId));
  return stored ? JSON.parse(stored) : [];
}

export function saveBlockedSlots(eventId: string, blocks: StoredBlockedSlot[]): void {
  if (typeof window === "undefined") return;
  localStorage.setItem(STORAGE_KEYS.blockedSlots(eventId), JSON.stringify(blocks));
}

export function addBlockedSlot(
  eventId: string,
  block: Omit<StoredBlockedSlot, "id" | "createdAt">
): void {
  const blocks = getBlockedSlots(eventId);
  const newBlock: StoredBlockedSlot = {
    ...block,
    id: `block-${Date.now()}-${Math.random().toString(36).substring(7)}`,
    createdAt: new Date().toISOString(),
  };
  saveBlockedSlots(eventId, [...blocks, newBlock]);
}

export function removeBlockedSlot(eventId: string, blockId: string): void {
  const blocks = getBlockedSlots(eventId);
  saveBlockedSlots(eventId, blocks.filter((b) => b.id !== blockId));
}

// TODO: Remove all localStorage functions when backend is ready