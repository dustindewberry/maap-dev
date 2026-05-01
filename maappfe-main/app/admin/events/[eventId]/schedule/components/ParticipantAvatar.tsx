"use client";

import type { ViewMode, Participant } from "../types";
import type { EventDelegate, EventSponsor } from "../../EventDataContext";
import styles from "../schedule.module.css";

interface ParticipantAvatarProps {
  participant: Participant;
  viewMode: ViewMode;
  event: {
    delegates: EventDelegate[];
    sponsors: EventSponsor[];
  } | null;
}

export function ParticipantAvatar({ participant, viewMode, event }: ParticipantAvatarProps) {
  if (viewMode === "delegates") {
    const delegate = event?.delegates.find((d) => d.id === participant.id);
    const avatarUrl = delegate?.headshot_url || "";
    const firstName = delegate?.first_name || "";
    const lastName = delegate?.last_name || "";
    const initials = ((firstName[0] || "") + (lastName[0] || "")).toUpperCase() || "—";
    
    return avatarUrl ? (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={avatarUrl}
        alt={participant.name}
        className={`object-cover flex-shrink-0 ${styles.avatarDefault}`}
      />
    ) : (
      <div className={`flex items-center justify-center text-white font-medium text-sm bg-primary-blue flex-shrink-0 ${styles.avatarDefault}`}>
        {initials}
      </div>
    );
  } else {
    // Sponsor view - use company name initials
    const sponsor = event?.sponsors.find((s) => s.id === participant.id);
    const companyName = sponsor?.sponsor_company?.company?.name || "";
    const initials = companyName.substring(0, 2).toUpperCase() || "—";
    
    return (
      <div className={`flex items-center justify-center text-white font-medium text-sm bg-primary-blue flex-shrink-0 ${styles.avatarDefault}`}>
        {initials}
      </div>
    );
  }
}
