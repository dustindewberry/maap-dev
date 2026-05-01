"use client";

/** Same behavior as Generate Schedule in EventShellClient (disabled state + tooltip). */
export function GenerateScheduleButton({
  canGenerate,
  generating,
  onClick,
  label = "Generate Schedule →",
}: {
  canGenerate: boolean;
  generating: boolean;
  onClick: () => void;
  label?: string;
}) {
  return (
    <div className="relative group inline-block">
      <button
        type="button"
        className={`btn-primary whitespace-nowrap ${canGenerate && !generating ? "" : "opacity-60 cursor-not-allowed"}`}
        disabled={!canGenerate || generating}
        onClick={onClick}
      >
        {generating ? "Generating…" : label}
      </button>
      {!canGenerate && !generating && (
        <div className="absolute bottom-full left-1/2 transform -translate-x-1/2 mb-2 px-3 py-2 bg-gray-900 text-white text-xs rounded-md whitespace-nowrap opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none z-10">
          Generate Schedule is disabled until all active sponsors submit rankings
          <div className="absolute top-full left-1/2 transform -translate-x-1/2 -mt-1 border-4 border-transparent border-t-gray-900" />
        </div>
      )}
    </div>
  );
}
