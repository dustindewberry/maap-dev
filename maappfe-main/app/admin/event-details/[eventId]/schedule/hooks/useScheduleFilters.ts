import { useMemo } from "react";
import type { FilterOption } from "../../../../lib/components/FilterSelect/FilterSelect";
import type { TimeSlot } from "../types";
import type { EventDto } from "../../EventDataContext";

interface UseScheduleFiltersProps {
  event: EventDto | null;
  timeSlots: TimeSlot[];
}

export function useScheduleFilters({ event, timeSlots }: UseScheduleFiltersProps) {
  const delegateOptions = useMemo<FilterOption[]>(() => {
    if (!event) return [];
    return event.delegates.map((d) => ({
      value: d.id,
      label: `${d.first_name} ${d.last_name}`.trim() || d.email,
    }));
  }, [event]);

  const sponsorOptions = useMemo<FilterOption[]>(() => {
    if (!event) return [];
    return event.sponsors.map((s) => ({
      value: s.id,
      label: s.sponsor_company?.company?.name || "Unknown Sponsor",
    }));
  }, [event]);

  const slotOptions = useMemo<FilterOption[]>(() => {
    return timeSlots.map((slot) => ({
      value: slot.id,
      label: slot.time,
    }));
  }, [timeSlots]);

  return {
    delegateOptions,
    sponsorOptions,
    slotOptions,
  };
}
