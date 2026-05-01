"use client";

import type { TimeSlot } from "../types";
import { formatMeetingTimeRange } from "../utils/formatting";
import styles from "../schedule.module.css";

interface MeetingRow {
  meeting: any;
  delegateName: string;
  sponsorName: string;
  slot: TimeSlot | undefined;
  meetingStatus: string;
  rankUsed: number;
}

interface ScheduleTableViewProps {
  meetingsBySlot: Map<string, MeetingRow[]>;
  timeSlots: TimeSlot[];
  meetingDuration?: number;
  conflictedMeetingIds: Set<string>;
}

export function ScheduleTableView({
  meetingsBySlot,
  timeSlots,
  meetingDuration = 30,
  conflictedMeetingIds,
}: ScheduleTableViewProps) {
  // Sort slots chronologically (by UTC date/time)
  const sortedSlots = Array.from(meetingsBySlot.entries()).sort(([slotIdA], [slotIdB]) => {
    const slotA = timeSlots.find((s) => s.id === slotIdA);
    const slotB = timeSlots.find((s) => s.id === slotIdB);
    if (!slotA || !slotB) return 0;
    return slotA.sortKey - slotB.sortKey;
  });

  if (sortedSlots.length === 0) {
    return (
      <div className="card-container p-6 text-sm text-gray-500 text-center">
        No meetings scheduled yet.
      </div>
    );
  }

  return (
    <div className="overflow-x-auto -mx-6 px-6 md:mx-0 md:px-0">
      <table className="min-w-full border border-gray-light">
        <thead>
          <tr className="bg-gray-light border-b border-gray-light">
            <th className="font-semibold text-sm text-gray-700 border-r border-gray-light px-4 py-3 text-left" style={{ width: "250px" }}>
              Slot
            </th>
            <th className="font-semibold text-sm text-gray-700 border-r border-gray-light px-4 py-3 text-left" style={{ width: "200px" }}>
              Delegate
            </th>
            <th className="font-semibold text-sm text-gray-700 border-r border-gray-light px-4 py-3 text-left" style={{ width: "200px" }}>
              Sponsor
            </th>
            <th className="font-semibold text-sm text-gray-700 border-r border-gray-light px-4 py-3 text-left" style={{ width: "120px" }}>
              Status
            </th>
            <th className="font-semibold text-sm text-gray-700 px-4 py-3 text-left" style={{ width: "80px" }}>
              Rank
            </th>
          </tr>
        </thead>
        <tbody>
          {sortedSlots.map(([slotId, slotMeetings], slotIndex) => {
            const slot = timeSlots.find((s) => s.id === slotId);
            const timeRange = formatMeetingTimeRange(slot, meetingDuration);
            
            return slotMeetings.map((item, meetingIndex) => {
              const hasConflict = conflictedMeetingIds.has(item.meeting.id);

              return (
              <tr
                key={`${item.meeting.id}-${meetingIndex}`}
                className={`transition-colors border-b border-gray-light ${
                  hasConflict ? "bg-red-50 hover:bg-red-100" : "hover:bg-gray-50"
                }`}
              >
                {/* Slot Column */}
                <td className="border-r border-gray-light px-4 py-3 align-top">
                  {meetingIndex === 0 && (
                    <div className="whitespace-nowrap">
                      <div className="text-base font-medium text-gray-900 mb-1">
                        Slot {slotIndex + 1}:
                      </div>
                      <div className="text-sm text-gray-600">{timeRange}</div>
                    </div>
                  )}
                </td>
                
                {/* Delegate Column */}
                <td className="border-r border-gray-light px-4 py-3">
                  <div className="text-sm text-gray-900">{item.delegateName}</div>
                </td>
                
                {/* Sponsor Column */}
                <td className="border-r border-gray-light px-4 py-3">
                  <div className="text-sm text-gray-900">{item.sponsorName}</div>
                </td>
                
                {/* Status Column */}
                <td className="border-r border-gray-light px-4 py-3">
                  <div className="text-sm text-gray-600 capitalize">{item.meetingStatus}</div>
                  {hasConflict && (
                    <div className="mt-1 inline-flex rounded bg-red-100 px-2 py-0.5 text-xs font-semibold text-red-700">
                      Conflict
                    </div>
                  )}
                </td>
                
                {/* Rank Column */}
                <td className="px-4 py-3">
                  <div className="text-sm text-gray-600">{item.rankUsed}</div>
                </td>
              </tr>
              );
            });
          })}
        </tbody>
      </table>
    </div>
  );
}
