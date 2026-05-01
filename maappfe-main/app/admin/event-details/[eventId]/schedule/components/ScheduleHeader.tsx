"use client";

import { Tabs } from "../../../../lib/components/Tabs/Tabs";
import { ViewSwitcher, type ViewType } from "../../../../lib/components/ViewSwitcher/ViewSwitcher";
import type { ViewMode } from "../types";
import { formatGeneratedDate } from "../utils";

const SCHEDULE_TABS = [
  { key: "delegates", label: "By Delegate" },
  { key: "sponsors", label: "By Sponsor" },
];

interface ScheduleStats {
  generatedDate: Date | null;
  meetingsCount: number;
  rankingPrefs: number;
  activeSlots: number;
}

interface ScheduleHeaderProps {
  stats: ScheduleStats;
  viewMode: ViewMode;
  onViewModeChange: (mode: ViewMode) => void;
  viewType: ViewType;
  onViewTypeChange: (type: ViewType) => void;
}

export function ScheduleHeader({
  stats,
  viewMode,
  onViewModeChange,
  viewType,
  onViewTypeChange,
}: ScheduleHeaderProps) {
  return (
    <div className="mb-4 sm:mb-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        {/* Left: Title and Stats */}
        <div className="min-w-0 flex-1">
          <h2 className="text-xl sm:text-2xl font-semibold text-gray-900 mb-2 sm:mb-3">Meeting Schedule</h2>
          <div className="flex items-center gap-2 sm:gap-4 text-xs sm:text-sm text-gray-600 flex-wrap">
            <div className="whitespace-nowrap">
              <span className="font-medium">Generated:</span>{" "}
              <span>{formatGeneratedDate(stats.generatedDate)}</span>
            </div>
            <div>{"\u00A0\u00A0|\u00A0\u00A0"}</div>
            <div className="whitespace-nowrap">
              <span className="font-medium">Meetings:</span> <span>{stats.meetingsCount}</span>
            </div>
            <div>{"\u00A0\u00A0|\u00A0\u00A0"}</div>
            <div className="whitespace-nowrap">
              <span className="font-medium">Ranking prefs:</span>{" "}
              <span>{stats.rankingPrefs}</span>
            </div>
            <div>{"\u00A0\u00A0|\u00A0\u00A0"}</div>
            <div className="whitespace-nowrap">
              <span className="font-medium">Active slots:</span>{" "}
              <span>{stats.activeSlots}</span>
            </div>
          </div>
        </div>

        {/* Right: View Switcher + Tabs */}
        <div className="flex items-center gap-header-controls flex-wrap">
          <Tabs
            tabs={SCHEDULE_TABS}
            activeTab={viewMode}
            onTabChange={(key) => onViewModeChange(key as ViewMode)}
          />
          <ViewSwitcher activeView={viewType} onViewChange={onViewTypeChange} />
        </div>
      </div>
    </div>
  );
}
