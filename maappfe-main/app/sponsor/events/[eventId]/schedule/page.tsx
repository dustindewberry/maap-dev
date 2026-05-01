import { redirect } from "next/navigation";

export default async function SponsorEventSchedulePage({
  params,
}: {
  params: Promise<{ eventId: string }>;
}) {
  const { eventId } = await params;
  redirect(`/sponsor/events/${eventId}/delegates`);
}
