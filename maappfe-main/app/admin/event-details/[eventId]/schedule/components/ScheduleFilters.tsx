"use client";

import { SearchInput } from "../../../../lib/components/SearchInput/SearchInput";
import { FilterSelect, type FilterOption } from "../../../../lib/components/FilterSelect/FilterSelect";

interface ScheduleFiltersProps {
  search: string;
  onSearchChange: (value: string) => void;
  delegateOptions: FilterOption[];
  sponsorOptions: FilterOption[];
  slotOptions: FilterOption[];
  filterDelegate: string;
  filterSponsor: string;
  filterSlot: string;
  onFilterDelegateChange: (value: string) => void;
  onFilterSponsorChange: (value: string) => void;
  onFilterSlotChange: (value: string) => void;
}

export function ScheduleFilters({
  search,
  onSearchChange,
  delegateOptions,
  sponsorOptions,
  slotOptions,
  filterDelegate,
  filterSponsor,
  filterSlot,
  onFilterDelegateChange,
  onFilterSponsorChange,
  onFilterSlotChange,
}: ScheduleFiltersProps) {
  return (
    <div className="mb-4">
      <div className="flex flex-col lg:flex-row gap-3 lg:gap-6 items-start lg:items-center">
        <div className="w-full lg:w-1/2">
          <SearchInput
            value={search}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Search..."
          />
        </div>
        <div className="flex flex-wrap lg:flex-nowrap gap-2 lg:gap-2 w-full lg:w-auto lg:flex-1">
          <FilterSelect
            label="Filter by:"
            options={delegateOptions}
            value={filterDelegate}
            onChange={(e) => onFilterDelegateChange(e.target.value)}
            placeholder="All Delegates"
          />
          <FilterSelect
            options={sponsorOptions}
            value={filterSponsor}
            onChange={(e) => onFilterSponsorChange(e.target.value)}
            placeholder="All Sponsors"
          />
          <FilterSelect
            options={slotOptions}
            value={filterSlot}
            onChange={(e) => onFilterSlotChange(e.target.value)}
            placeholder="All Slots"
          />
        </div>
      </div>
    </div>
  );
}
