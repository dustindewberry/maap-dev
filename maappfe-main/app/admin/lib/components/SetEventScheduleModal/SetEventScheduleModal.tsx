"use client";

import { useState, useEffect } from "react";
import { EditModal } from "../EditModal/EditModal";

interface SetEventScheduleModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSave: (config: ScheduleConfig) => void;
  existingConfig?: ScheduleConfig | null;
}

export interface ScheduleConfig {
  type: "template" | "custom";
  templateId?: string;
  startTime?: string; // "08:00"
  endTime?: string; // "17:00"
  meetingDuration?: number; // minutes: 30, 45, 60, 75, 90, 105, 120
}

const AGENDA_TEMPLATES = [
  { id: "standard-8-5", name: "Standard (8 AM - 5 PM, 30 min slots)" },
  { id: "standard-9-5", name: "Standard (9 AM - 5 PM, 30 min slots)" },
  { id: "extended-8-6", name: "Extended (8 AM - 6 PM, 30 min slots)" },
  { id: "compact-9-4", name: "Compact (9 AM - 4 PM, 30 min slots)" },
  { id: "long-7-7", name: "Long Day (7 AM - 7 PM, 30 min slots)" },
];

const MEETING_DURATIONS = [
  { value: 30, label: "30 minutes" },
  { value: 45, label: "45 minutes" },
  { value: 60, label: "1 hour" },
  { value: 75, label: "1 hour 15 minutes" },
  { value: 90, label: "1 hour 30 minutes" },
  { value: 105, label: "1 hour 45 minutes" },
  { value: 120, label: "2 hours" },
];

export function SetEventScheduleModal({
  isOpen,
  onClose,
  onSave,
  existingConfig,
}: SetEventScheduleModalProps) {
  const [scheduleType, setScheduleType] = useState<"template" | "custom">(
    existingConfig?.type || "template"
  );
  const [templateId, setTemplateId] = useState(existingConfig?.templateId || "");
  const [startTime, setStartTime] = useState(existingConfig?.startTime || "08:00");
  const [endTime, setEndTime] = useState(existingConfig?.endTime || "17:00");
  const [meetingDuration, setMeetingDuration] = useState(
    existingConfig?.meetingDuration || 30
  );

  useEffect(() => {
    if (existingConfig) {
      setScheduleType(existingConfig.type);
      setTemplateId(existingConfig.templateId || "");
      setStartTime(existingConfig.startTime || "08:00");
      setEndTime(existingConfig.endTime || "17:00");
      setMeetingDuration(existingConfig.meetingDuration || 30);
    }
  }, [existingConfig]);

  const handleSave = () => {
    const config: ScheduleConfig = {
      type: scheduleType,
      ...(scheduleType === "template"
        ? { templateId }
        : { startTime, endTime, meetingDuration }),
    };
    onSave(config);
  };

  return (
    <EditModal
      isOpen={isOpen}
      onClose={onClose}
      title="Set Event Schedule"
      onSave={handleSave}
      saveLabel="Set Event Schedule"
    >
      <div className="space-y-6">
        {/* Radio Options */}
        <div className="space-y-3">
          <label className="flex items-center gap-3 cursor-pointer">
            <input
              type="radio"
              name="scheduleType"
              value="template"
              checked={scheduleType === "template"}
              onChange={(e) => setScheduleType(e.target.value as "template")}
              className="w-4 h-4 text-[#0D5EBF] focus:ring-[#0D5EBF]"
            />
            <span className="text-sm font-medium text-gray-700">Use agenda template</span>
          </label>

          <label className="flex items-center gap-3 cursor-pointer">
            <input
              type="radio"
              name="scheduleType"
              value="custom"
              checked={scheduleType === "custom"}
              onChange={(e) => setScheduleType(e.target.value as "custom")}
              className="w-4 h-4 text-[#0D5EBF] focus:ring-[#0D5EBF]"
            />
            <span className="text-sm font-medium text-gray-700">Set custom event hours</span>
          </label>
        </div>

        {/* Template Selection */}
        {scheduleType === "template" && (
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">
              Agenda template
            </label>
            <select
              value={templateId}
              onChange={(e) => setTemplateId(e.target.value)}
              className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#0D5EBF] focus:border-transparent"
            >
              <option value="">Select a template</option>
              {AGENDA_TEMPLATES.map((template) => (
                <option key={template.id} value={template.id}>
                  {template.name}
                </option>
              ))}
            </select>
            <p className="mt-1 text-xs text-gray-500">
              Applies predefined meeting slots and breaks.
            </p>
          </div>
        )}

        {/* Custom Hours */}
        {scheduleType === "custom" && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Start time
                </label>
                <input
                  type="time"
                  value={startTime}
                  onChange={(e) => setStartTime(e.target.value)}
                  className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#0D5EBF] focus:border-transparent"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  End time
                </label>
                <input
                  type="time"
                  value={endTime}
                  onChange={(e) => setEndTime(e.target.value)}
                  className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#0D5EBF] focus:border-transparent"
                />
              </div>
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                Meeting duration
              </label>
              <select
                value={meetingDuration}
                onChange={(e) => setMeetingDuration(parseInt(e.target.value, 10))}
                className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#0D5EBF] focus:border-transparent"
              >
                {MEETING_DURATIONS.map((duration) => (
                  <option key={duration.value} value={duration.value}>
                    {duration.label}
                  </option>
                ))}
              </select>
              <p className="mt-1 text-xs text-gray-500">
                Step of time in table (slot duration)
              </p>
            </div>
          </div>
        )}
      </div>
    </EditModal>
  );
}
