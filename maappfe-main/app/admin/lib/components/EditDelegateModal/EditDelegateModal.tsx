"use client";

import { useState, useEffect } from "react";
import { EditModal } from "../EditModal/EditModal";
import type { EventDelegate } from "../../../event-details/[eventId]/EventDataContext";

interface EditDelegateModalProps {
  isOpen: boolean;
  onClose: () => void;
  delegate: EventDelegate | null;
  onSave: (data: Partial<EventDelegate>) => Promise<void>;
}

const GRADE_OPTIONS = [
  { value: "gold", label: "Gold" },
  { value: "silver", label: "Silver" },
  { value: "bronze", label: "Bronze" },
  { value: "platinum", label: "Platinum" },
  { value: "diamond", label: "Diamond" },
];

export function EditDelegateModal({
  isOpen,
  onClose,
  delegate,
  onSave,
}: EditDelegateModalProps) {
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [email, setEmail] = useState("");
  const [company, setCompany] = useState("");
  const [position, setPosition] = useState("");
  const [industries, setIndustries] = useState<string[]>([]);
  const [newIndustry, setNewIndustry] = useState("");
  const [maxMeetings, setMaxMeetings] = useState<number | null>(null);
  const [grade, setGrade] = useState("");

  useEffect(() => {
    if (delegate) {
      setFirstName(delegate.first_name || "");
      setLastName(delegate.last_name || "");
      setEmail(delegate.email || "");
      setCompany(delegate.company?.name || "");
      setPosition(delegate.title || "");
      // TODO: Get industries from delegate when available
      setIndustries([]);
      setMaxMeetings(delegate.max_meetings_override);
      // TODO: Get grade from delegate when available
      setGrade("");
    }
  }, [delegate]);

  const handleAddIndustry = () => {
    if (newIndustry.trim() && !industries.includes(newIndustry.trim())) {
      setIndustries([...industries, newIndustry.trim()]);
      setNewIndustry("");
    }
  };

  const handleRemoveIndustry = (industry: string) => {
    setIndustries(industries.filter((i) => i !== industry));
  };

  const handleSave = async () => {
    if (!delegate) return;

    const updatedData: Partial<EventDelegate> = {
      first_name: firstName,
      last_name: lastName,
      email: email,
      title: position,
      max_meetings_override: maxMeetings,
      company: {
        ...delegate.company,
        name: company,
      },
      // TODO: Add industries and grade when backend supports them
    };

    await onSave(updatedData);
    onClose();
  };

  return (
    <EditModal
      isOpen={isOpen}
      onClose={onClose}
      title="Edit Delegate"
      onSave={handleSave}
    >
      <div className="space-y-4">
        {/* Name */}
        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              First Name *
            </label>
            <input
              type="text"
              value={firstName}
              onChange={(e) => setFirstName(e.target.value)}
              className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#0D5EBF] focus:border-transparent"
              required
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              Last Name *
            </label>
            <input
              type="text"
              value={lastName}
              onChange={(e) => setLastName(e.target.value)}
              className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#0D5EBF] focus:border-transparent"
              required
            />
          </div>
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

        {/* Company */}
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">
            Company *
          </label>
          <input
            type="text"
            value={company}
            onChange={(e) => setCompany(e.target.value)}
            className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#0D5EBF] focus:border-transparent"
            required
          />
        </div>

        {/* Position */}
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">
            Position *
          </label>
          <input
            type="text"
            value={position}
            onChange={(e) => setPosition(e.target.value)}
            className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#0D5EBF] focus:border-transparent"
            required
          />
        </div>

        {/* Industry (Multiple) */}
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">
            Industry
          </label>
          <div className="flex gap-2 mb-2">
            <input
              type="text"
              value={newIndustry}
              onChange={(e) => setNewIndustry(e.target.value)}
              onKeyPress={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  handleAddIndustry();
                }
              }}
              placeholder="Add industry"
              className="flex-1 px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#0D5EBF] focus:border-transparent"
            />
            <button
              type="button"
              onClick={handleAddIndustry}
              className="px-4 py-2 text-sm font-medium text-white bg-[#0D5EBF] rounded-md hover:bg-[#0a4da3] transition-colors"
            >
              Add
            </button>
          </div>
          {industries.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {industries.map((industry, index) => (
                <span
                  key={index}
                  className="inline-flex items-center gap-1 px-3 py-1 bg-gray-100 text-gray-800 rounded-full text-sm"
                >
                  {industry}
                  <button
                    type="button"
                    onClick={() => handleRemoveIndustry(industry)}
                    className="text-gray-500 hover:text-gray-700"
                  >
                    <svg width="14" height="14" viewBox="0 0 14 14" fill="none">
                      <path
                        d="M10.5 3.5L3.5 10.5M3.5 3.5L10.5 10.5"
                        stroke="currentColor"
                        strokeWidth="1.5"
                        strokeLinecap="round"
                      />
                    </svg>
                  </button>
                </span>
              ))}
            </div>
          )}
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

        {/* Grade */}
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">
            Grade
          </label>
          <select
            value={grade}
            onChange={(e) => setGrade(e.target.value)}
            className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#0D5EBF] focus:border-transparent"
          >
            <option value="">Select grade</option>
            {GRADE_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </div>
      </div>
    </EditModal>
  );
}
