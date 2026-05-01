import RankingClient from "./RankingClient";
import { redirect } from "next/navigation";

async function getEventType(eventId: string): Promise<string> {
  try {
    const baseUrl =
      process.env.NEXT_PUBLIC_APP_URL ||
      process.env.NEXT_PUBLIC_SITE_URL ||
      "http://localhost:3000";
    const res = await fetch(`${baseUrl}/api/events/${eventId}`, { cache: "no-store" });
    if (!res.ok) return "";
    const data = (await res.json().catch(() => null)) as
      | { event_type?: string; conference_type?: string }
      | null;
    return (data?.event_type || data?.conference_type || "").toLowerCase();
  } catch {
    return "";
  }
}

export default async function RankingPage({
  params,
}: {
  params: Promise<{ eventId: string; sponsorshipId: string }>;
}) {
  // Keep Next 16 signature; client reads the ids via props.
  const { eventId, sponsorshipId } = await params;
  if ((await getEventType(eventId)) === "dinner") {
    redirect(`/admin/events/${eventId}/sponsors`);
  }
  return <RankingClient eventId={eventId} sponsorshipId={sponsorshipId} />;
}
