"use client";

import { useState, useEffect } from "react";
import { EditModal } from "../EditModal/EditModal";
import type { EventSponsor } from "../../../event-details/[eventId]/EventDataContext";

interface EditSponsorModalProps {
  isOpen: boolean;
  onClose: () => void;
  sponsor: EventSponsor | null;
  onSave: (data: Partial<EventSponsor>) => Promise<void>;
}

const PACKAGE_OPTIONS = [
  { value: "diamond", label: "Diamond" },
  { value: "platinum", label: "Platinum" },
  { value: "gold", label: "Gold" },
  { value: "silver", label: "Silver" },
  { value: "bronze", label: "Bronze" },
];

export function EditSponsorModal({
  isOpen,
  onClose,
  sponsor,
  onSave,
}: EditSponsorModalProps) {
  const [companyName, setCompanyName] = useState("");
  const [email, setEmail] = useState("");
  const [packageType, setPackageType] = useState("");
  const [maxMeetings, setMaxMeetings] = useState<number | null>(null);

  useEffect(() => {
    if (sponsor) {
      setCompanyName(sponsor.sponsor_company?.company?.name || "");
      // TODO: Get email from sponsor when available
      setEmail("");
      setPackageType(
        sponsor.sponsorship_level_name?.toLowerCase() ||
        sponsor.sponsorship_level?.name?.toLowerCase() ||
        ""
      );
      setMaxMeetings(sponsor.max_meetings_override);
    }
  }, [sponsor]);

  const handleSave = async () => {
    if (!sponsor) return;

    const updatedData: Partial<EventSponsor> = {
      max_meetings_override: maxMeetings,
      sponsorship_level_name: packageType
        ? PACKAGE_OPTIONS.find((p) => p.value === packageType)?.label || packageType
        : sponsor.sponsorship_level_name,
      sponsor_company: {
        ...sponsor.sponsor_company,
        company: {
          ...sponsor.sponsor_company.company,
          name: companyName,
        },
      },
      // TODO: Add email when backend supports it
    };

    await onSave(updatedData);
    onClose();
  };

  return (
    <EditModal
      isOpen={isOpen}
      onClose={onClose}
      title="Edit Sponsor"
      onSave={handleSave}
    >
      <div className="space-y-4">
        {/* Company Name */}
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">
            Company Name *
          </label>
          <input
            type="text"
            value={companyName}
            onChange={(e) => setCompanyName(e.target.value)}
            className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#0D5EBF] focus:border-transparent"
            required
          />
        </div>

        {/* Email */}
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">
            Email (User Account) *
          </label>
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#0D5EBF] focus:border-transparent"
            required
          />
        </div>

        {/* Package */}
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">
            Package *
          </label>
          <select
            value={packageType}
            onChange={(e) => setPackageType(e.target.value)}
            className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#0D5EBF] focus:border-transparent"
            required
          >
            <option value="">Select package</option>
            {PACKAGE_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </div>

        {/* Max Meetings */}
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">
            Max Meetings
          </label>
          <input
            type="number"
            value={maxMeetings || ""}
            onChange={(e) =>
              setMaxMeetings(e.target.value ? parseInt(e.target.value, 10) : null)
            }
            min="0"
            className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#0D5EBF] focus:border-transparent"
          />
        </div>
      </div>
    </EditModal>
  );
}
