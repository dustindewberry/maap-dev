export type ViewMode = "delegates" | "sponsors";

export interface TimeSlot {
  id: string;
  time: string;
  hour: number;
  minute: number;
}

export interface Participant {
  id: string;
  name: string;
  email: string;
}
