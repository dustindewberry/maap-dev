import EventShellClient from "./EventShellClient";

export default async function EventLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ eventId: string }>;
}) {
  const { eventId } = await params;

  return <EventShellClient eventId={eventId}>{children}</EventShellClient>;
}