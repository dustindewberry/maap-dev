"use client";

import { useEventData } from "./EventDataContext";

export default function DescriptionClient() {
  const { event, loading, error } = useEventData();

  if (loading) {
    return <div className="text-sm text-gray-500">Loading event description…</div>;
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
      <h4 className="text-lg font-semibold text-gray-900 mb-4">Event Description</h4>
      <p className="text-sm sm:text-base text-gray-700 leading-relaxed whitespace-pre-line">
        Chief Human Resource Officers are facing a variety of fresh challenges, and the problem is most events they go to don't have the high level research, insights, and access to the most innovative technology solution providers that they need to move their businesses forward. Our Assemblies offer unrivaled access to the world's leading enterprises while discussing the hottest topics within the industry, including intelligent HR automation, fostering employee advocacy, digital dexterity, and redesigning the world of work.
        <br />
        <br />
Our Assembly agendas are data-driven and curated by our industry-expert Advisory Board (a group of trailblazers with a proven record of digitally transforming their organizations from the ground up) as well as by our award-winning research partners and leaders that attend our events. To be one of our event delegates, you need to be personally invited to join by a member of the Millennium Alliance or have an approved application to be a part of the Assembly. This ensures that our events remain high-level and relevant to the C-Suite, and makes peer-to-peer learning one of the most valuable takeaways from the experience. Our mission is to provide everyone attending with the knowledge and connections they need to transform their organizations efficiently.
      </p>
    </div>
  );
}
