import type { ScheduleConfig } from "../../../lib/components/SetEventScheduleModal/SetEventScheduleModal";
import type { TimeSlot } from "./types";

export function generateTimeSlots(config: ScheduleConfig): TimeSlot[] {
  const slots: TimeSlot[] = [];
  
  let startHour = 8;
  let startMinute = 0;
  let endHour = 17;
  let endMinute = 0;
  let duration = 30;

  if (config.type === "template") {
    // Apply template logic
    const template = config.templateId;
    if (template === "standard-8-5") {
      startHour = 8;
      startMinute = 0;
      endHour = 17;
      endMinute = 0;
      duration = 30;
    } else if (template === "standard-9-5") {
      startHour = 9;
      startMinute = 0;
      endHour = 17;
      endMinute = 0;
      duration = 30;
    } else if (template === "extended-8-6") {
      startHour = 8;
      startMinute = 0;
      endHour = 18;
      endMinute = 0;
      duration = 30;
    } else if (template === "compact-9-4") {
      startHour = 9;
      startMinute = 0;
      endHour = 16;
      endMinute = 0;
      duration = 30;
    } else if (template === "long-7-7") {
      startHour = 7;
      startMinute = 0;
      endHour = 19;
      endMinute = 0;
      duration = 30;
    }
  } else {
    // Custom hours
    const [startH, startM] = (config.startTime || "08:00").split(":").map(Number);
    const [endH, endM] = (config.endTime || "17:00").split(":").map(Number);
    startHour = startH;
    startMinute = startM;
    endHour = endH;
    endMinute = endM;
    duration = config.meetingDuration || 30;
  }

  let hour = startHour;
  let minute = startMinute;

  while (hour < endHour || (hour === endHour && minute <= endMinute)) {
    const timeStr = formatTime(hour, minute);
    slots.push({
      id: `${hour}-${minute}`,
      time: timeStr,
      hour,
      minute,
    });

    minute += duration;
    if (minute >= 60) {
      minute = minute % 60;
      hour++;
    }
  }

  return slots;
}

export function formatTime(hour: number, minute: number): string {
  const period = hour >= 12 ? "PM" : "AM";
  const displayHour = hour > 12 ? hour - 12 : hour === 0 ? 12 : hour;
  return `${displayHour}:${minute.toString().padStart(2, "0")} ${period}`;
}

export function formatMeetingDate(startDate: string): string {
  const date = new Date(startDate);
  return date.toLocaleDateString("en-US", {
    month: "long",
    day: "numeric",
    year: "numeric",
  });
}

export function formatMeetingTimeRange(
  slot: TimeSlot | undefined,
  config: ScheduleConfig | null
): string {
  if (!slot || !config) return "";
  
  const duration = config.type === "template" ? 30 : (config.meetingDuration || 30);
  const startHour = slot.hour;
  const startMinute = slot.minute;
  
  // Calculate end time
  let endMinute = startMinute + duration;
  let endHour = startHour;
  if (endMinute >= 60) {
    endMinute = endMinute % 60;
    endHour = endHour + 1;
  }
  
  const startTime = formatTime(startHour, startMinute);
  const endTime = formatTime(endHour, endMinute);
  
  return `${startTime} - ${endTime}`;
}

export function formatGeneratedDate(date: Date | null): string {
  if (!date) return "Not generated";
  return date.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}
