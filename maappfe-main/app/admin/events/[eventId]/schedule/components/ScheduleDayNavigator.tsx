"use client";

import { formatScheduleNavDay } from "../utils/formatting";

function Chevron({ direction }: { direction: "left" | "right" }) {
  return (
    <svg
      width="20"
      height="20"
      viewBox="0 0 20 20"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={direction === "left" ? "rotate-180" : undefined}
      aria-hidden
    >
      <path
        d="M7.5 15L12.5 10L7.5 5"
        stroke="#4A4E5A"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

interface ScheduleDayNavigatorProps {
  days: string[];
  selectedDay: string | null;
  onSelectDay: (isoDate: string) => void;
}

export function ScheduleDayNavigator({ days, selectedDay, onSelectDay }: ScheduleDayNavigatorProps) {
  if (days.length === 0 || !selectedDay) return null;

  const index = days.indexOf(selectedDay);
  const canPrev = index > 0;
  const canNext = index >= 0 && index < days.length - 1;

  const goPrev = () => {
    if (!canPrev) return;
    onSelectDay(days[index - 1]);
  };

  const goNext = () => {
    if (!canNext) return;
    onSelectDay(days[index + 1]);
  };

  return (
    <div className="mb-4 flex items-center justify-center gap-2 sm:gap-3">
      <button
        type="button"
        onClick={goPrev}
        disabled={!canPrev}
        className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-lg border border-gray-200 bg-white text-gray-700 transition-colors hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-40"
        aria-label="Previous event day"
      >
        <Chevron direction="left" />
      </button>
      <span className="min-w-[12rem] text-center text-base font-semibold text-gray-900 sm:min-w-[13rem]">
        {formatScheduleNavDay(selectedDay)}
      </span>
      <button
        type="button"
        onClick={goNext}
        disabled={!canNext}
        className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-lg border border-gray-200 bg-white text-gray-700 transition-colors hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-40"
        aria-label="Next event day"
      >
        <Chevron direction="right" />
      </button>
    </div>
  );
}
