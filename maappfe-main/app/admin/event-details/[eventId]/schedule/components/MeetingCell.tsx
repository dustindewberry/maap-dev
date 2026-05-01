"use client";

import type { TimeSlot } from "../types";
import type { ScheduleConfig } from "../../../../lib/components/SetEventScheduleModal/SetEventScheduleModal";
import { formatMeetingTimeRange } from "../utils";
import styles from "../schedule.module.css";

interface MeetingCellProps {
  meetingName: string;
  meetingTimeRange: string;
}

export function MeetingCell({ meetingName, meetingTimeRange }: MeetingCellProps) {
  return (
    <div className={`h-full flex items-center bg-white ${styles.meetingCellWrapper}`}>
      <div className={`flex items-center h-full ${styles.meetingCellInner}`}>
        <div className="flex flex-col min-w-0 flex-1">
          <div className={`truncate ${styles.meetingCellName}`}>
            {meetingName}
          </div>
          <div className={`truncate ${styles.meetingCellTime}`}>
            {meetingTimeRange}
          </div>
        </div>
      </div>
    </div>
  );
}
