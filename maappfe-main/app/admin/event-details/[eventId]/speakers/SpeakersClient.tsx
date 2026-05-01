"use client";

import { useState } from "react";
import { useEventData } from "../EventDataContext";

type Speaker = {
  id: string;
  name: string;
  position: string;
  company: string;
  imageUrl?: string | null;
};

// Sample speakers data - TODO: Replace with actual data from backend
const sampleSpeakers: Speaker[] = [
  {
    id: "1",
    name: "Mark Zorbas",
    position: "Chief People Officer",
    company: "ALS Global",
  },
  {
    id: "2",
    name: "Sarah Johnson",
    position: "VP of Human Resources",
    company: "TechCorp Inc.",
  },
  {
    id: "3",
    name: "Michael Chen",
    position: "Chief HR Officer",
    company: "Global Solutions",
  },
  {
    id: "4",
    name: "Emily Rodriguez",
    position: "Head of People Operations",
    company: "InnovateNow",
  },
  {
    id: "5",
    name: "David Thompson",
    position: "VP Talent Acquisition",
    company: "FutureWorks",
  },
  {
    id: "6",
    name: "Lisa Anderson",
    position: "Chief People Officer",
    company: "Enterprise Group",
  },
  {
    id: "7",
    name: "James Wilson",
    position: "Head of HR",
    company: "Digital Dynamics",
  },
  {
    id: "8",
    name: "Maria Garcia",
    position: "VP Human Resources",
    company: "Strategic Partners",
  },
];

function SpeakerCard({ speaker }: { speaker: Speaker }) {
  const [imageError, setImageError] = useState(false);
  const hasImage = speaker.imageUrl && !imageError;

  return (
    <div
      className="flex flex-col items-center p-4 rounded-lg border"
      style={{
        border: "1px solid #D8DBDF",
        borderRadius: "8px",
      }}
    >
      {/* Speaker Image */}
      <div
        className="w-[70px] h-[70px] rounded overflow-hidden bg-gray-200 flex items-center justify-center mb-3"
        style={{
          borderRadius: "4px",
          aspectRatio: "1/1",
        }}
      >
        {hasImage ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={speaker.imageUrl || ""}
            alt={speaker.name}
            className="w-full h-full object-cover"
            onError={() => setImageError(true)}
          />
        ) : (
          <div className="w-full h-full bg-gray-200" />
        )}
      </div>

      {/* Name */}
      <div
        className="text-center mb-1 overflow-hidden text-ellipsis whitespace-nowrap w-full"
        style={{
          color: "#25272C",
          fontFamily: "var(--Typeface-Family-Text, 'Circular Std')",
          fontSize: "18px",
          fontWeight: 700,
          lineHeight: "160%",
        }}
      >
        {speaker.name}
      </div>

      {/* Position */}
      <div
        className="text-center mb-1 overflow-hidden text-ellipsis whitespace-nowrap w-full"
        style={{
          color: "#4A4E5A",
          fontFamily: "var(--Typeface-Family-Text, 'Circular Std')",
          fontSize: "14px",
          fontWeight: 400,
          lineHeight: "160%",
        }}
      >
        {speaker.position}
      </div>

      {/* Company */}
      <div
        className="text-center overflow-hidden text-ellipsis whitespace-nowrap w-full"
        style={{
          color: "#4A4E5A",
          fontFamily: "var(--Typeface-Family-Text, 'Circular Std')",
          fontSize: "14px",
          fontWeight: 700,
          lineHeight: "160%",
        }}
      >
        {speaker.company}
      </div>
    </div>
  );
}

export default function SpeakersClient() {
  const { event, loading, error } = useEventData();

  // TODO: Get speakers from event data when available
  const speakers = sampleSpeakers;

  if (loading) {
    return <div className="text-sm text-gray-500">Loading speakers…</div>;
  }

  if (error) {
    return (
      <div className="rounded-xl border bg-white p-6">
        <div className="text-sm text-red-600">{error}</div>
      </div>
    );
  }

  if (!event) {
    return <div className="text-sm text-gray-500">No event data.</div>;
  }

  return (
    <div className="bg-white">
      <h4 className="text-lg font-semibold text-gray-900 mb-6">Speakers</h4>
      
      <div
        className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-2"
        style={{
          gap: "8px",
        }}
      >
        {speakers.map((speaker) => (
          <SpeakerCard key={speaker.id} speaker={speaker} />
        ))}
      </div>
    </div>
  );
}
