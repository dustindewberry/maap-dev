"use client";

import { createContext, useContext, ReactNode } from "react";
import { useListFilters } from "../../hooks/useListFilters";

interface ListControlsContextValue {
  search: string;
  setSearch: (value: string) => void;
  filter: string;
  setFilter: (value: string) => void;
  filters: Record<string, string>;
  setFilters: (filters: Record<string, string>) => void;
  setFilterValue: (key: string, value: string) => void;
  sort: string;
  setSort: (value: string) => void;
  isFilterModalOpen: boolean;
  openFilterModal: () => void;
  closeFilterModal: () => void;
  isSortModalOpen: boolean;
  openSortModal: () => void;
  closeSortModal: () => void;
  clearFilters: () => void;
  hasActiveFilters: () => boolean;
}

const ListControlsContext = createContext<ListControlsContextValue | null>(null);

export function useListControlsContext() {
  const context = useContext(ListControlsContext);
  if (!context) {
    throw new Error("useListControlsContext must be used within ListControlsProvider");
  }
  return context;
}

interface ListControlsProviderProps {
  children: ReactNode;
  initialSearch?: string;
  initialFilter?: string;
  initialFilters?: Record<string, string>;
  initialSort?: string;
}

export function ListControlsProvider({
  children,
  initialSearch,
  initialFilter,
  initialFilters,
  initialSort,
}: ListControlsProviderProps) {
  const filters = useListFilters({
    initialSearch,
    initialFilter,
    initialFilters,
    initialSort,
  });

  return (
    <ListControlsContext.Provider value={filters}>
      {children}
    </ListControlsContext.Provider>
  );
}
