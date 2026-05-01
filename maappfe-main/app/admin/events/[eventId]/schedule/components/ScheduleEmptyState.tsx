"use client";

import { GenerateScheduleButton } from "./GenerateScheduleButton";

export function ScheduleEmptyState({
  canGenerate,
  generating,
  onGenerate,
}: {
  canGenerate: boolean;
  generating: boolean;
  onGenerate: () => void;
}) {
  return (
    <div className="bg-white">
      <div className="card-container p-8 text-center">
        <h2 className="text-xl font-semibold text-gray-900 mb-2">
          Schedule hasn&apos;t been created yet
        </h2>
        <p className="text-sm text-gray-600 mb-6 max-w-2xl mx-auto">
          You need to generate a schedule before meetings can be displayed.
        </p>
        <div className="flex justify-center">
          <GenerateScheduleButton
            canGenerate={canGenerate}
            generating={generating}
            onClick={onGenerate}
          />
        </div>
        <p className="text-xs text-gray-500 mt-4">
          Schedule will be generated based on event settings and rankings.
        </p>
      </div>
    </div>
  );
}
