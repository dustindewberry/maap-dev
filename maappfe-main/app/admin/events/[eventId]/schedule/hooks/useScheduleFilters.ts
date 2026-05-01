import { useMemo } from "react";
import type { FilterOption } from "../../../../lib/components/FilterSelect/FilterSelect";
import type { TimeSlot } from "../types";
import { formatSlotHeaderTime } from "../utils/formatting";
import type { EventDelegate, EventSponsor } from "../../EventDataContext";

interface UseScheduleFiltersProps {
  event: {
    delegates: EventDelegate[];
    sponsors: EventSponsor[];
  } | null;
  timeSlots: TimeSlot[];
}

export function useScheduleFilters({ event, timeSlots }: UseScheduleFiltersProps) {
  const delegateOptions = useMemo<FilterOption[]>(() => {
    if (!event) return [];
    return event.delegates.map((d) => ({
      value: d.id,
      label: `${d.first_name ?? ""} ${d.last_name ?? ""}`.trim() || d.email || "Unknown",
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
      label: formatSlotHeaderTime(slot),
    }));
  }, [timeSlots]);

  return {
    delegateOptions,
    sponsorOptions,
    slotOptions,
  };
}
