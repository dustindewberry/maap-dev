import SponsorEventShellClient from "./EventShellClient";

export default async function SponsorEventLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ eventId: string }>;
}) {
  const { eventId } = await params;
  return <SponsorEventShellClient eventId={eventId}>{children}</SponsorEventShellClient>;
}
