"use client";

import { MeetingCell } from "./MeetingCell";
import type { TimeSlot, Participant, ViewMode } from "../types";
import type { StoredMeeting, StoredBlockedSlot } from "../../../../lib/utils/scheduleStorage";
import type { ScheduleConfig } from "../../../../lib/components/SetEventScheduleModal/SetEventScheduleModal";
import { formatMeetingTimeRange } from "../utils";
import { PlusIcon, LockIcon } from "../../../../lib/components/Icons";
import styles from "../schedule.module.css";

interface ScheduleCellProps {
  slot: TimeSlot;
  participant: Participant;
  viewMode: ViewMode;
  isBlocked: boolean;
  meeting: StoredMeeting | undefined;
  event: {
    delegates: Array<{ id: string; first_name?: string; last_name?: string; headshot_url?: string | null }>;
    sponsors: Array<{ id: string; sponsor_company?: { company?: { name?: string } } }>;
  } | null;
  scheduleConfig: ScheduleConfig | null;
  timeSlots: TimeSlot[];
  onSlotClick: (participantId: string, timeSlotId: string, time: string) => void;
}

export function ScheduleCell({
  slot,
  participant,
  viewMode,
  isBlocked,
  meeting,
  event,
  scheduleConfig,
  timeSlots,
  onSlotClick,
}: ScheduleCellProps) {
  const handleClick = () => {
    onSlotClick(participant.id, slot.id, slot.time);
  };

  // Get meeting details if there's a meeting
  let meetingName = "";
  let meetingTimeRange = "";
  if (meeting) {
    const meetingDelegate = event?.delegates.find((d) => d.id === meeting.delegateId);
    const meetingSponsor = event?.sponsors.find((s) => s.id === meeting.sponsorId);
    
    if (viewMode === "delegates") {
      meetingName = meetingSponsor?.sponsor_company?.company?.name || "Unknown Sponsor";
    } else {
      meetingName = meetingDelegate
        ? `${meetingDelegate.first_name} ${meetingDelegate.last_name}`.trim() || "Unknown Delegate"
        : "Unknown Delegate";
    }
    
    meetingTimeRange = formatMeetingTimeRange(
      timeSlots.find((s) => s.id === meeting.timeSlotId),
      scheduleConfig
    );
  }

  return (
    <div
      className={`border-r border-gray-light last:border-r-0 cursor-pointer transition-all relative group ${styles.scheduleCell} ${
        isBlocked ? styles.scheduleCellBlocked : "bg-white"
      }`}
      onClick={handleClick}
      title={
        isBlocked
          ? "Blocked - Click to unblock"
          : meeting
          ? "Meeting scheduled - Click to view"
          : "Click to block or set meeting"
      }
    >
      {meeting && (
        <MeetingCell meetingName={meetingName} meetingTimeRange={meetingTimeRange} />
      )}
      {isBlocked && !meeting && (
        <div className="flex items-center justify-center h-full">
          <LockIcon />
        </div>
      )}
      {!meeting && !isBlocked && (
        <div className="absolute inset-0 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
          <div className={`flex items-center justify-center ${styles.scheduleCellHoverOverlay}`}>
            <PlusIcon />
          </div>
        </div>
      )}
    </div>
  );
}
