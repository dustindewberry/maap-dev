"use client";

import { ScheduleCell } from "./ScheduleCell";
import { ParticipantAvatar } from "./ParticipantAvatar";
import type { TimeSlot, Participant, ViewMode } from "../types";
import type { StoredMeeting } from "../utils/adapters";
import type { EventDelegate, EventSponsor } from "../../EventDataContext";
import { formatSlotHeaderTime } from "../utils/formatting";
import styles from "../schedule.module.css";

interface ScheduleCellsViewProps {
  timeSlots: TimeSlot[];
  participants: Participant[];
  viewMode: ViewMode;
  event: {
    delegates: EventDelegate[];
    sponsors: EventSponsor[];
  } | null;
  blockedSlots: Array<{ participantId: string; timeSlotId: string }>;
  meetings: StoredMeeting[];
  isSlotBlocked: (participantId: string, timeSlotId: string) => boolean;
  getMeetingAtSlot: (participantId: string, timeSlotId: string) => StoredMeeting | undefined;
  onSlotClick: (participantId: string, timeSlotId: string, time: string) => void;
  meetingDuration?: number;
  conflictedMeetingIds: Set<string>;
}

export function ScheduleCellsView({
  timeSlots,
  participants,
  viewMode,
  event,
  blockedSlots,
  meetings,
  isSlotBlocked,
  getMeetingAtSlot,
  onSlotClick,
  meetingDuration = 30,
  conflictedMeetingIds,
}: ScheduleCellsViewProps) {
  return (
    <div className="overflow-x-auto -mx-6 px-6 md:mx-0 md:px-0">
      <div className="inline-block min-w-full">
        <div className="border border-gray-light rounded-lg overflow-hidden">
          {/* Header Row */}
          <div
            className={`grid bg-gray-50 border-b border-gray-light ${styles.scheduleGrid}`}
            style={{
              "--time-slots-count": timeSlots.length,
            } as React.CSSProperties}
          >
            <div className="p-3 font-semibold text-sm text-gray-700 border-r border-gray-light sticky left-0 bg-gray-50 z-10 whitespace-nowrap">
              {viewMode === "delegates" ? "Delegate" : "Sponsor"}
            </div>
            {timeSlots.map((slot) => (
              <div
                key={slot.id}
                className={`p-2 text-xs text-center text-gray-600 border-r border-gray-light last:border-r-0 whitespace-nowrap flex items-center justify-center ${styles.scheduleCellHeader}`}
              >
                {formatSlotHeaderTime(slot)}
              </div>
            ))}
          </div>

          {/* Participant Rows */}
          <div className="divide-y divide-gray-light">
            {participants.map((participant) => (
              <div
                key={participant.id}
                className={`grid hover:bg-gray-50 transition-colors ${styles.scheduleGridRow}`}
                style={{
                  "--time-slots-count": timeSlots.length,
                } as React.CSSProperties}
              >
                {/* Participant Name */}
                <div className="p-3 border-r border-gray-light sticky left-0 bg-white z-10 flex items-center gap-3 min-w-0">
                  <ParticipantAvatar participant={participant} viewMode={viewMode} event={event} />
                  <div className="min-w-0 flex-1">
                    <div className="font-medium text-sm text-gray-900 truncate">
                      {participant.name}
                    </div>
                    <div className="text-xs text-gray-700 truncate">10/12</div>
                  </div>
                </div>

                {/* Time Slots */}
                {timeSlots.map((slot) => {
                  const meeting = getMeetingAtSlot(participant.id, slot.id);
                  const hasConflict = Boolean(meeting && conflictedMeetingIds.has(meeting.id));

                  return (
                    <ScheduleCell
                      key={slot.id}
                      slot={slot}
                      participant={participant}
                      viewMode={viewMode}
                      isBlocked={isSlotBlocked(participant.id, slot.id)}
                      meeting={meeting}
                      hasConflict={hasConflict}
                      event={event}
                      timeSlots={timeSlots}
                      onSlotClick={onSlotClick}
                      meetingDuration={meetingDuration}
                    />
                  );
                })}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
