"use client";

import { useState, useEffect } from "react";
import { EditModal } from "../EditModal/EditModal";
import type { EventDelegate, EventSponsor } from "../../../event-details/[eventId]/EventDataContext";

interface AddMeetingModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSave: (meeting: NewMeeting) => void;
  onBlock?: () => void;
  delegates: EventDelegate[];
  sponsors: EventSponsor[];
  timeSlot: string;
  timeSlotLabel?: string;
  participantId?: string;
  viewMode: "delegates" | "sponsors";
}

export interface NewMeeting {
  delegateId: string;
  sponsorId: string;
  timeSlotId: string;
  time: string;
}

export function AddMeetingModal({
  isOpen,
  onClose,
  onSave,
  onBlock,
  delegates,
  sponsors,
  timeSlot,
  timeSlotLabel,
  participantId,
  viewMode,
}: AddMeetingModalProps) {
  const [selectedDelegate, setSelectedDelegate] = useState("");
  const [selectedSponsor, setSelectedSponsor] = useState("");

  useEffect(() => {
    // Pre-select if participant is provided
    if (participantId && viewMode === "delegates") {
      setSelectedDelegate(participantId);
    } else if (participantId && viewMode === "sponsors") {
      setSelectedSponsor(participantId);
    }
  }, [participantId, viewMode]);

  const handleSave = () => {
    if (!selectedDelegate || !selectedSponsor) {
      alert("Please select both a delegate and a sponsor");
      return;
    }

    onSave({
      delegateId: selectedDelegate,
      sponsorId: selectedSponsor,
      timeSlotId: timeSlot,
      time: timeSlot, // Will be formatted properly
    });
  };

  return (
    <EditModal
      isOpen={isOpen}
      onClose={onClose}
      title={participantId ? "Block Time or Set Meeting" : "Add Meeting"}
      onSave={handleSave}
      saveLabel="Set Meeting"
    >
      <div className="space-y-4">
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">
            Time Slot
          </label>
          <input
            type="text"
            value={timeSlotLabel || timeSlot}
            disabled
            className="w-full px-3 py-2 border border-gray-300 rounded-md bg-gray-50 text-gray-600"
          />
        </div>

        {onBlock && participantId && (
          <div className="pb-4 border-b border-gray-200">
            <button
              onClick={() => {
                onBlock();
                onClose();
              }}
              className="w-full px-4 py-2 text-sm font-medium text-white bg-red-600 rounded-md hover:bg-red-700 transition-colors"
            >
              Block Time
            </button>
            <p className="mt-2 text-xs text-gray-500 text-center">
              Or fill the form below to set a meeting
            </p>
          </div>
        )}

        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">
            Delegate *
          </label>
          <select
            value={selectedDelegate}
            onChange={(e) => setSelectedDelegate(e.target.value)}
            className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#0D5EBF] focus:border-transparent"
            required
          >
            <option value="">Select delegate</option>
            {delegates.map((d) => (
              <option key={d.id} value={d.id}>
                {`${d.first_name} ${d.last_name}`.trim() || d.email}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">
            Sponsor *
          </label>
          <select
            value={selectedSponsor}
            onChange={(e) => setSelectedSponsor(e.target.value)}
            className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#0D5EBF] focus:border-transparent"
            required
          >
            <option value="">Select sponsor</option>
            {sponsors.map((s) => (
              <option key={s.id} value={s.id}>
                {s.sponsor_company?.company?.name || "Unknown Sponsor"}
              </option>
            ))}
          </select>
        </div>
      </div>
    </EditModal>
  );
}
