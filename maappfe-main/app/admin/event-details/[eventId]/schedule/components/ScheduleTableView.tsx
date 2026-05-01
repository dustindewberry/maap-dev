"use client";

import type { TimeSlot } from "../types";
import type { StoredMeeting } from "../../../../lib/utils/scheduleStorage";
import type { ScheduleConfig } from "../../../../lib/components/SetEventScheduleModal/SetEventScheduleModal";
import { formatMeetingDate, formatMeetingTimeRange } from "../utils";
import styles from "../schedule.module.css";

interface MeetingRow {
  meeting: StoredMeeting;
  delegateName: string;
  sponsorName: string;
  slot: TimeSlot | undefined;
  meetingStatus: string;
  rankUsed: number;
}

interface ScheduleTableViewProps {
  meetingsBySlot: Map<string, MeetingRow[]>;
  timeSlots: TimeSlot[];
  scheduleConfig: ScheduleConfig | null;
  event: {
    start_date: string;
  } | null;
}

export function ScheduleTableView({
  meetingsBySlot,
  timeSlots,
  scheduleConfig,
  event,
}: ScheduleTableViewProps) {
  // Sort slots chronologically
  const sortedSlots = Array.from(meetingsBySlot.entries()).sort(([slotIdA], [slotIdB]) => {
    const slotA = timeSlots.find((s) => s.id === slotIdA);
    const slotB = timeSlots.find((s) => s.id === slotIdB);
    if (!slotA || !slotB) return 0;
    if (slotA.hour !== slotB.hour) return slotA.hour - slotB.hour;
    return slotA.minute - slotB.minute;
  });

  if (sortedSlots.length === 0) {
    return (
      <div className="card-container p-6 text-sm text-gray-500 text-center">
        No meetings scheduled yet.
      </div>
    );
  }

  const meetingDate = event ? formatMeetingDate(event.start_date) : "";

  return (
    <div className="overflow-x-auto -mx-6 px-6 md:mx-0 md:px-0">
      <div className="inline-block min-w-full">
        <div className="border border-gray-light overflow-hidden">
          {/* Header Row */}
          <div className="grid border-b border-gray-light bg-gray-light" style={{
            gridTemplateColumns: "minmax(200px, auto) 1fr 1fr minmax(100px, 120px) minmax(60px, 80px)",
          }}>
            <div className={`font-semibold text-sm text-gray-700 border-r border-gray-light ${styles.tableHeader}`}>
              Slot
            </div>
            <div className={`font-semibold text-sm text-gray-700 border-r border-gray-light ${styles.tableHeader}`}>
              Delegate
            </div>
            <div className={`font-semibold text-sm text-gray-700 border-r border-gray-light ${styles.tableHeader}`}>
              Sponsor
            </div>
            <div className={`font-semibold text-sm text-gray-700 border-r border-gray-light ${styles.tableHeader}`}>
              Status
            </div>
            <div className={`font-semibold text-sm text-gray-700 ${styles.tableHeader}`}>
              Rank
            </div>
          </div>

          {/* Rows */}
          <div className="divide-y divide-gray-light">
            {sortedSlots.map(([slotId, slotMeetings], slotIndex) => {
              const slot = timeSlots.find((s) => s.id === slotId);
              const timeRange = formatMeetingTimeRange(slot, scheduleConfig);
              
              return slotMeetings.map((item, meetingIndex) => (
                <div
                  key={`${item.meeting.id}-${meetingIndex}`}
                  className="grid hover:bg-gray-50 transition-colors"
                  style={{
                    gridTemplateColumns: "minmax(200px, auto) 1fr 1fr minmax(100px, 120px) minmax(60px, 80px)",
                  }}
                >
                  {/* Slot Column */}
                  <div className={`border-r border-gray-light flex items-center ${styles.tableCell}`}>
                    {meetingIndex === 0 && (
                      <div className="whitespace-nowrap">
                        <div className="text-base font-medium text-gray-900 mb-1">
                          Slot {slotIndex + 1}:
                        </div>
                        <div className="text-sm text-gray-600">
                          {meetingDate}
                          {"\u00A0\u00A0|\u00A0\u00A0"}
                          {timeRange}
                        </div>
                      </div>
                    )}
                  </div>
                  
                  {/* Delegate Column */}
                  <div className={`border-r border-gray-light flex items-center ${styles.tableCell}`}>
                    <div className="text-sm text-gray-900">{item.delegateName}</div>
                  </div>
                  
                  {/* Sponsor Column */}
                  <div className={`border-r border-gray-light flex items-center ${styles.tableCell}`}>
                    <div className="text-sm text-gray-900">{item.sponsorName}</div>
                  </div>
                  
                  {/* Status Column */}
                  <div className={`border-r border-gray-light flex items-center ${styles.tableCell}`}>
                    <div className="text-sm text-gray-600 capitalize">{item.meetingStatus}</div>
                  </div>
                  
                  {/* Rank Column */}
                  <div className={`flex items-center ${styles.tableCell}`}>
                    <div className="text-sm text-gray-600">{item.rankUsed}</div>
                  </div>
                </div>
              ));
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
