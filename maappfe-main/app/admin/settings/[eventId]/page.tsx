import EventSettingsClient from "./EventSettingsClient";
import { ReactElement } from "react";

export default async function SettingsPage({
  params,
}: {
  params: Promise<{ eventId: string }>;
}): Promise<ReactElement> {
  const { eventId } = await params;
  return <EventSettingsClient eventId={eventId} />;
}
