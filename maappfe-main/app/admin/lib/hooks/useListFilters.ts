import { useState } from "react";

export interface UseListFiltersOptions {
  initialSearch?: string;
  initialFilter?: string;
  initialFilters?: Record<string, string>; // For multiple filters
  initialSort?: string;
}

export function useListFilters(options: UseListFiltersOptions = {}) {
  const [search, setSearch] = useState(options.initialSearch || "");
  const [filter, setFilter] = useState(options.initialFilter || "");
  const [filters, setFilters] = useState<Record<string, string>>(options.initialFilters || {});
  const [sort, setSort] = useState(options.initialSort || "");
  const [isFilterModalOpen, setIsFilterModalOpen] = useState(false);
  const [isSortModalOpen, setIsSortModalOpen] = useState(false);

  const openFilterModal = () => setIsFilterModalOpen(true);
  const closeFilterModal = () => setIsFilterModalOpen(false);
  const openSortModal = () => setIsSortModalOpen(true);
  const closeSortModal = () => setIsSortModalOpen(false);

  const setFilterValue = (key: string, value: string) => {
    setFilters((prev) => ({ ...prev, [key]: value }));
  };

  const clearFilters = () => {
    setSearch("");
    setFilter("");
    setFilters({});
    setSort(options.initialSort || "");
  };

  const hasActiveFilters = () => {
    return !!filter || Object.values(filters).some((v) => !!v);
  };

  return {
    search,
    setSearch,
    filter,
    setFilter,
    filters,
    setFilters,
    setFilterValue,
    sort,
    setSort,
    isFilterModalOpen,
    openFilterModal,
    closeFilterModal,
    isSortModalOpen,
    openSortModal,
    closeSortModal,
    clearFilters,
    hasActiveFilters,
  };
}
