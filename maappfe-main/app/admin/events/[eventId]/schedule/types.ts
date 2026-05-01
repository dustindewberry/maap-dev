export type ViewMode = "delegates" | "sponsors";

export interface TimeSlot {
  id: string;
  time: string;
  hour: number;
  minute: number;
  date: string;
  sortKey: number;
  slotType?: "standard" | "manual_override";
  isManualOverride?: boolean;
}

export interface Participant {
  id: string;
  name: string;
  email: string;
}
