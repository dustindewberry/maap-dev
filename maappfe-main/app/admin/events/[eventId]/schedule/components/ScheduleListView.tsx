"use client";

import type { TimeSlot } from "../types";

interface MeetingListItem {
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

interface ScheduleListViewProps {
  meetings: MeetingListItem[];
  timeSlots: TimeSlot[];
}

export function ScheduleListView({ meetings, timeSlots }: ScheduleListViewProps) {
  // Group meetings by slot
  const meetingsBySlot = new Map<string, MeetingListItem[]>();
  meetings.forEach((meeting) => {
    const slotId = meeting.timeSlotId;
    if (!meetingsBySlot.has(slotId)) {
      meetingsBySlot.set(slotId, []);
    }
    meetingsBySlot.get(slotId)!.push(meeting);
  });

  // Sort slots chronologically (by UTC date/time)
  const sortedSlots = Array.from(meetingsBySlot.entries()).sort(([slotIdA], [slotIdB]) => {
    const slotA = timeSlots.find((s) => s.id === slotIdA);
    const slotB = timeSlots.find((s) => s.id === slotIdB);
    if (!slotA || !slotB) return 0;
    return slotA.sortKey - slotB.sortKey;
  });

  if (meetings.length === 0) {
    return (
      <div className="card-container p-6 text-sm text-gray-500 text-center">
        No meetings scheduled yet.
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {sortedSlots.map(([slotId, slotMeetings], slotIndex) => {
        return (
          <div key={slotId} className="space-y-3">
            <h3 className="text-lg font-semibold text-gray-900">
              Slot {slotIndex + 1}
            </h3>
            {slotMeetings.map((meeting) => (
              <div
                key={meeting.id}
                className="card-container py-4 px-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4"
              >
                {/* Left Side */}
                <div className="flex-1 space-y-2">
                  {/* Delegate Name - Body Large */}
                  <div className="text-base font-medium text-gray-900">
                    {meeting.delegateName}
                  </div>
                  
                  {/* Sponsor Name | Status | Rank Used - Body Small */}
                  <div className="text-sm text-gray-600">
                    <span>{meeting.sponsorName}</span>
                    <span>{", "}</span>
                    <span className="capitalize">{meeting.meetingStatus}</span>
                    <span>{"\u00A0\u00A0|\u00A0\u00A0"}</span>
                    <span>Rank used: {meeting.rankUsed}</span>
                  </div>
                  
                  {/* Date | Time - 14px, #4A4E5A */}
                  <div className="text-sm text-gray-medium">{meeting.timeRange}</div>
                </div>
                
                {/* Right Side - Status Badge */}
                <div className="flex items-start">
                  <span className="badge-success">
                    {meeting.rightStatus}
                  </span>
                </div>
              </div>
            ))}
          </div>
        );
      })}
    </div>
  );
}
