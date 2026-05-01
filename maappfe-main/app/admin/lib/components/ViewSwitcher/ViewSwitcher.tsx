"use client";

export type ViewType = "cells" | "table" | "list";

interface ViewSwitcherProps {
  activeView: ViewType;
  onViewChange: (view: ViewType) => void;
}

const CellsIcon = ({ active }: { active: boolean }) => (
  <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none">
    <path
      d="M1.5 3.75C1.5 2.50736 2.50736 1.5 3.75 1.5L8.25 1.5C9.49264 1.5 10.5 2.50736 10.5 3.75V8.25C10.5 9.49264 9.49264 10.5 8.25 10.5H3.75C2.50736 10.5 1.5 9.49264 1.5 8.25L1.5 3.75ZM3.75 3C3.33579 3 3 3.33579 3 3.75V8.25C3 8.66421 3.33579 9 3.75 9H8.25C8.66421 9 9 8.66421 9 8.25V3.75C9 3.33579 8.66421 3 8.25 3H3.75ZM13.5 3.75C13.5 2.50736 14.5074 1.5 15.75 1.5L20.25 1.5C21.4926 1.5 22.5 2.50736 22.5 3.75V8.25C22.5 9.49264 21.4926 10.5 20.25 10.5H15.75C14.5074 10.5 13.5 9.49264 13.5 8.25V3.75ZM15.75 3C15.3358 3 15 3.33579 15 3.75V8.25C15 8.66421 15.3358 9 15.75 9H20.25C20.6642 9 21 8.66421 21 8.25V3.75C21 3.33579 20.6642 3 20.25 3H15.75ZM1.5 15.75C1.5 14.5074 2.50736 13.5 3.75 13.5H8.25C9.49264 13.5 10.5 14.5074 10.5 15.75V20.25C10.5 21.4926 9.49264 22.5 8.25 22.5H3.75C2.50736 22.5 1.5 21.4926 1.5 20.25L1.5 15.75ZM3.75 15C3.33579 15 3 15.3358 3 15.75V20.25C3 20.6642 3.33579 21 3.75 21H8.25C8.66421 21 9 20.6642 9 20.25V15.75C9 15.3358 8.66421 15 8.25 15H3.75ZM13.5 15.75C13.5 14.5074 14.5074 13.5 15.75 13.5H20.25C21.4926 13.5 22.5 14.5074 22.5 15.75V20.25C22.5 21.4926 21.4926 22.5 20.25 22.5H15.75C14.5074 22.5 13.5 21.4926 13.5 20.25V15.75ZM15.75 15C15.3358 15 15 15.3358 15 15.75V20.25C15 20.6642 15.3358 21 15.75 21H20.25C20.6642 21 21 20.6642 21 20.25V15.75C21 15.3358 20.6642 15 20.25 15H15.75Z"
      fill={active ? "#0D5EBF" : "#5B616E"}
    />
  </svg>
);

const TableIcon = ({ active }: { active: boolean }) => (
  <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none">
    <path
      d="M0 2.25C0 1.00736 1.00736 0 2.25 0H21.75C22.9926 0 24 1.00736 24 2.25V21.75C24 22.9926 22.9926 24 21.75 24H2.25C1.00736 24 0 22.9926 0 21.75V2.25ZM2.25 1.5C1.83579 1.5 1.5 1.83579 1.5 2.25V7.5H7.5V1.5H2.25ZM7.5 9H1.5V15H7.5V9ZM9 15H15V9H9V15ZM7.5 16.5H1.5V21.75C1.5 22.1642 1.83579 22.5 2.25 22.5H7.5V16.5ZM9 16.5V22.5H15V16.5H9ZM16.5 16.5V22.5H21.75C22.1642 22.5 22.5 22.1642 22.5 21.75V16.5H16.5ZM16.5 15H22.5V9H16.5V15ZM16.5 7.5H22.5V2.25C22.5 1.83579 22.1642 1.5 21.75 1.5H16.5V7.5ZM15 7.5V1.5H9V7.5H15Z"
      fill={active ? "#0D5EBF" : "#5B616E"}
    />
  </svg>
);

const ListIcon = ({ active }: { active: boolean }) => (
  <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none">
    <path
      d="M19.9 13.5H4.1C2.6 13.5 2 14.14 2 15.73V19.77C2 21.36 2.6 22 4.1 22H19.9C21.4 22 22 21.36 22 19.77V15.73C22 14.14 21.4 13.5 19.9 13.5Z"
      stroke={active ? "#0D5EBF" : "#5B616E"}
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <path
      d="M19.9 2H4.1C2.6 2 2 2.64 2 4.23V8.27C2 9.86 2.6 10.5 4.1 10.5H19.9C21.4 10.5 22 9.86 22 8.27V4.23C22 2.64 21.4 2 19.9 2Z"
      stroke={active ? "#0D5EBF" : "#5B616E"}
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

export function ViewSwitcher({ activeView, onViewChange }: ViewSwitcherProps) {
  return (
    <div className="flex items-center gap-3">
      <button
        onClick={() => onViewChange("cells")}
        className={`p-1 transition-colors ${activeView === "cells" ? "text-[#0D5EBF]" : "text-[#5B616E] hover:text-gray-900"}`}
        aria-label="Cells view"
      >
        <CellsIcon active={activeView === "cells"} />
      </button>
      <button
        onClick={() => onViewChange("table")}
        className={`p-1 transition-colors ${activeView === "table" ? "text-[#0D5EBF]" : "text-[#5B616E] hover:text-gray-900"}`}
        aria-label="Table view"
      >
        <TableIcon active={activeView === "table"} />
      </button>
      <button
        onClick={() => onViewChange("list")}
        className={`p-1 transition-colors ${activeView === "list" ? "text-[#0D5EBF]" : "text-[#5B616E] hover:text-gray-900"}`}
        aria-label="List view"
      >
        <ListIcon active={activeView === "list"} />
      </button>
    </div>
  );
}
