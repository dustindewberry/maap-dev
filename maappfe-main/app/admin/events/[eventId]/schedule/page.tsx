import ScheduleClient from "./ScheduleClient";
import { ReactElement } from "react";

export default async function SchedulePage({
  params,
}: {
  params: Promise<{ eventId: string }>;
}): Promise<ReactElement> {
  const { eventId } = await params;
  return <ScheduleClient eventId={eventId} />;
}