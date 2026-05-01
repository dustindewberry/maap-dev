"use client";

import { FilterSelect, type FilterOption } from "../../../../../admin/lib/components/FilterSelect/FilterSelect";
import { SearchInput } from "../../../../../admin/lib/components/SearchInput/SearchInput";

type DelegatesFiltersProps = {
  search: string;
  onSearchChange: (value: string) => void;
  track: string;
  onTrackChange: (value: string) => void;
  trackOptions: FilterOption[];
};

export function DelegatesFilters({
  search,
  onSearchChange,
  track,
  onTrackChange,
  trackOptions,
}: DelegatesFiltersProps) {
  return (
    <div className="mt-4 flex flex-col min-[1120px]:flex-row gap-3 min-[1120px]:gap-4 mb-2">
      <div className="w-full min-[1120px]:flex-1">
        <SearchInput
          value={search}
          onChange={(e) => onSearchChange(e.target.value)}
          placeholder="Search delegates"
        />
      </div>
      <div className="flex gap-3 flex-wrap min-[1120px]:flex-nowrap min-[1120px]:flex-shrink-0">
        <FilterSelect
          label="Filter by:"
          options={trackOptions}
          value={track}
          onChange={(e) => onTrackChange(e.target.value)}
          placeholder="All Tracks"
          style={{ width: "140px" }}
        />
      </div>
    </div>
  );
}
