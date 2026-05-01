"use client";

interface ScheduleEmptyStateProps {
  onOpenModal: () => void;
}

export function ScheduleEmptyState({ onOpenModal }: ScheduleEmptyStateProps) {
  return (
    <div className="bg-white">
      <div className="card-container p-8 text-center">
        <h2 className="text-xl font-semibold text-gray-900 mb-2">
          Schedule hasn't been created yet
        </h2>
        <p className="text-sm text-gray-600 mb-6 max-w-2xl mx-auto">
          You need to set the event schedule structure before meetings can be generated.
          Define event hours or apply an agenda template to create available meeting slots.
        </p>
        <button
          onClick={onOpenModal}
          className="btn-primary"
        >
          Set Event Schedule
        </button>
        <p className="text-xs text-gray-500 mt-4">
          You can adjust time blocks and restrictions later.
        </p>
      </div>
    </div>
  );
}
