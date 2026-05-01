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
  exporting: boolean;
  onExport: () => void;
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
  exporting,
  onExport,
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
            style={{ width: "140px" }}
          />
          <FilterSelect
            options={sponsorOptions}
            value={filterSponsor}
            onChange={(e) => onFilterSponsorChange(e.target.value)}
            placeholder="All Sponsors"
            style={{ width: "140px" }}
          />
          <FilterSelect
            options={slotOptions}
            value={filterSlot}
            onChange={(e) => onFilterSlotChange(e.target.value)}
            placeholder="All Slots"
            style={{ width: "140px" }}
          />
          <button
            type="button"
            onClick={onExport}
            disabled={exporting}
            className="btn-secondary inline-flex items-center justify-center gap-2 whitespace-nowrap px-3 py-2 text-xs sm:text-sm disabled:cursor-not-allowed disabled:opacity-60"
          >
            CSV
            <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 16 16" fill="none">
              <path
                d="M0.5 9.90002C0.776142 9.90002 1 10.1239 1 10.4L1 12.9C1 13.4523 1.44772 13.9 2 13.9L14 13.9C14.5523 13.9 15 13.4523 15 12.9V10.4C15 10.1239 15.2239 9.90002 15.5 9.90002C15.7761 9.90002 16 10.1239 16 10.4L16 12.9C16 14.0046 15.1046 14.9 14 14.9L2 14.9C0.895431 14.9 0 14.0046 0 12.9L0 10.4C0 10.1239 0.223858 9.90002 0.5 9.90002Z"
                fill="currentColor"
              />
              <path
                d="M7.64645 11.8536C7.84171 12.0488 8.15829 12.0488 8.35355 11.8536L11.3536 8.85355C11.5488 8.65829 11.5488 8.34171 11.3536 8.14645C11.1583 7.95118 10.8417 7.95118 10.6464 8.14645L8.5 10.2929L8.5 1.5C8.5 1.22386 8.27614 1 8 1C7.72386 1 7.5 1.22386 7.5 1.5L7.5 10.2929L5.35355 8.14645C5.15829 7.95118 4.84171 7.95118 4.64645 8.14645C4.45118 8.34171 4.45118 8.65829 4.64645 8.85355L7.64645 11.8536Z"
                fill="currentColor"
              />
            </svg>
          </button>
        </div>
      </div>
    </div>
  );
}
