import EventSettingsClient from "./EventSettingsClient";
import { ReactElement } from "react";

export default async function EventSettingsPage({
  params,
}: {
  params: Promise<{ eventId: string }>;
}): Promise<ReactElement> {
  const { eventId } = await params;
  return <EventSettingsClient eventId={eventId} />;
}
