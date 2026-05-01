"use client";

import { ReactNode } from "react";
import { SearchInput } from "../SearchInput/SearchInput";
import { FilterSelect } from "../FilterSelect/FilterSelect";
import { SortSelect } from "../SortSelect/SortSelect";
import { FilterButton } from "../FilterButton/FilterButton";
import { SortButton } from "../SortButton/SortButton";
import { FilterModal } from "../FilterModal/FilterModal";
import { useListControlsContext } from "./ListControlsContext";
import { FilterOption } from "../FilterSelect/FilterSelect";
import { SortOption } from "../SortSelect/SortSelect";

interface FilterConfig {
  key: string;
  options: FilterOption[];
  label?: string;
  placeholder?: string;
}

interface ListControlsProps {
  searchPlaceholder?: string;
  searchWidth?: "full" | "half"; // For dashboard vs list pages
  // Single filter (simple case)
  filterOptions?: FilterOption[];
  filterLabel?: string;
  filterPlaceholder?: string;
  // Multiple filters (dashboard case)
  filters?: FilterConfig[];
  filterModalTitle?: string;
  filterModalContent?: ReactNode;
  onClearFilters?: () => void;
  sortOptions: SortOption[];
}

export function ListControls({
  searchPlaceholder = "Search...",
  searchWidth = "full",
  filterOptions = [],
  filterLabel = "Filter by:",
  filterPlaceholder = "All",
  filters,
  filterModalTitle = "Filter",
  filterModalContent,
  onClearFilters,
  sortOptions,
}: ListControlsProps) {
  const {
    search,
    setSearch,
    filter,
    setFilter,
    filters: multiFilters,
    setFilterValue,
    sort,
    setSort,
    isFilterModalOpen,
    openFilterModal,
    closeFilterModal,
    isSortModalOpen,
    openSortModal,
    closeSortModal,
    hasActiveFilters,
  } = useListControlsContext();

  // Use multiple filters if provided, otherwise fall back to single filter
  const useMultipleFilters = !!filters && filters.length > 0;
  const searchWidthClass = searchWidth === "half" ? "w-1/2 min-[1120px]:w-1/2" : "w-full";
  const hasActive = hasActiveFilters();

  return (
    <div className="mt-4 gap-3 min-[1120px]:gap-6 w-full flex flex-row justify-between">
      <div className={searchWidthClass}>
        <SearchInput
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={searchPlaceholder}
        />
      </div>
      
      <div className="flex min-[1120px]:hidden gap-3 flex-1 justify-end">
        {/* Mobile Filter Button */}
        <FilterButton onClick={openFilterModal} active={hasActive} />
        
        {/* Mobile Sort Button */}
        <SortButton onClick={openSortModal} active={false} />
      </div>

      <div className="hidden min-[1120px]:flex gap-6 flex-row items-center justify-between">
        <div className="flex gap-3">
          {useMultipleFilters ? (
            // Multiple filters (dashboard)
            filters.map((filterConfig) => (
              <FilterSelect
                key={filterConfig.key}
                label={filterConfig.key === filters[0]?.key ? filterConfig.label || "Filter by:" : undefined}
                options={filterConfig.options}
                value={multiFilters[filterConfig.key] || ""}
                onChange={(e) => setFilterValue(filterConfig.key, e.target.value)}
                placeholder={filterConfig.placeholder || "All"}
              />
            ))
          ) : (
            // Single filter (simple case)
            filterOptions.length > 0 && (
              <FilterSelect
                label={filterLabel}
                options={filterOptions}
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
                placeholder={filterPlaceholder}
              />
            )
          )}
        </div>
        
        {/* Desktop Sort */}
        <SortSelect
          options={sortOptions}
          value={sort}
          onChange={(e) => setSort(e.target.value)}
        />
      </div>

      {/* Mobile Filter Modal */}
      {filterModalContent && (
        <FilterModal
          isOpen={isFilterModalOpen}
          onClose={closeFilterModal}
          title={filterModalTitle}
        >
          {filterModalContent}
          {onClearFilters && (
            <button
              onClick={() => {
                onClearFilters();
                closeFilterModal();
              }}
              className="w-full mt-4 px-4 py-2 text-sm text-gray-600 hover:text-gray-900"
            >
              Clear Filters
            </button>
          )}
        </FilterModal>
      )}

      {/* Mobile Sort Modal */}
      <FilterModal
        isOpen={isSortModalOpen}
        onClose={closeSortModal}
        title="Sort"
      >
        <div className="space-y-2">
          {sortOptions.map((option) => (
            <button
              key={option.value}
              onClick={() => {
                setSort(option.value);
                closeSortModal();
              }}
              className={`w-full text-left px-4 py-3 rounded-md border transition-colors ${
                sort === option.value
                  ? "border-primary bg-primary-light"
                  : "border-gray-200 hover:border-gray-300"
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="text-sm font-medium">{option.label}</span>
                {sort === option.value && (
                  <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
                    <path
                      d="M13.3334 4L6.00002 11.3333L2.66669 8"
                      stroke="currentColor"
                      className="text-primary"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                )}
              </div>
            </button>
          ))}
        </div>
      </FilterModal>
    </div>
  );
}
