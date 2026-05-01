"use client";

import { useMemo, useState, useEffect } from "react";
import { useEventData } from "../EventDataContext";
import { normalize, searchInFields } from "../../../lib/utils/list";
import { SearchInput } from "../../../lib/components/SearchInput/SearchInput";
import { getMeetings, type StoredMeeting } from "../../../lib/utils/scheduleStorage";

export default function MatchesClient() {
  const { event, loading, error, reloadEvent } = useEventData();
  const [search, setSearch] = useState("");
  const [meetings, setMeetings] = useState<StoredMeeting[]>([]);

  // TODO: change later to data from backend - Load meetings from localStorage
  useEffect(() => {
    if (event) {
      const storedMeetings = getMeetings(event.id);
      setMeetings(storedMeetings);
    }
  }, [event]);

  const getDelegateName = (delegateId: string): string => {
    const delegate = event?.delegates.find((d) => d.id === delegateId);
    if (!delegate) return "Unknown Delegate";
    return `${delegate.first_name} ${delegate.last_name}`.trim() || "—";
  };

  const getSponsorName = (sponsorId: string): string => {
    const sponsor = event?.sponsors.find((s) => s.id === sponsorId);
    if (!sponsor) return "Unknown Sponsor";
    return sponsor.sponsor_company?.company?.name || "—";
  };

  const filteredMeetings = useMemo(() => {
    if (!event) return [];

    return meetings.filter((meeting) => {
      if (!search) return true;

      const delegateName = getDelegateName(meeting.delegateId);
      const sponsorName = getSponsorName(meeting.sponsorId);

      return searchInFields(search, [
        delegateName,
        sponsorName,
        meeting.time || "",
        meeting.status || "",
      ]);
    });
  }, [meetings, search, event]);

  const getStatusBadge = (status?: string) => {
    switch (status) {
      case "confirmed":
        return (
          <span className="badge-success">
            Confirmed
          </span>
        );
      case "cancelled":
        return (
          <span className="inline-flex items-center px-2 py-1 rounded-full text-xs font-medium bg-red-50 text-red-700">
            Cancelled
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center px-2 py-1 rounded-full text-xs font-medium bg-gray-100 text-gray-700">
            Scheduled
          </span>
        );
    }
  };

  if (loading) return <div className="text-sm text-gray-500">Loading matches…</div>;
  if (error) {
    return (
      <div className="rounded-xl border bg-white p-6">
        <div className="text-sm text-red-600">{error}</div>
        <button className="mt-3 underline text-sm" onClick={reloadEvent}>
          Retry
        </button>
      </div>
    );
  }
  if (!event) return <div className="text-sm text-gray-500">No event data.</div>;

  return (
    <div className="bg-white">
      {/* Search */}
      <div className="mb-4">
        <SearchInput
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search matches by delegate, sponsor, or time..."
        />
      </div>

      {/* Matches List */}
      <div className="space-y-3">
        {filteredMeetings.length === 0 ? (
          <div className="card-container p-6 text-sm text-gray-500 text-center">
            {search ? "No matches found." : "No matches scheduled yet."}
          </div>
        ) : (
          filteredMeetings.map((meeting) => (
            <div
              key={meeting.id}
              className="card-container py-4 px-4 sm:px-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4"
            >
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-3 sm:gap-4 flex-wrap">
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-gray-900 truncate">
                      {getDelegateName(meeting.delegateId)}
                    </div>
                    <div className="text-xs text-gray-500">Delegate</div>
                  </div>
                  <div className="text-gray-300 hidden sm:block">•</div>
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-gray-900 truncate">
                      {getSponsorName(meeting.sponsorId)}
                    </div>
                    <div className="text-xs text-gray-500">Sponsor</div>
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-3 sm:gap-4 flex-shrink-0">
                <div className="text-left sm:text-right">
                  <div className="text-sm font-medium text-gray-900 whitespace-nowrap">{meeting.time}</div>
                  <div className="text-xs text-gray-500">Time</div>
                </div>
                {getStatusBadge(meeting.status)}
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
