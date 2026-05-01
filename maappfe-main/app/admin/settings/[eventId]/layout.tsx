import SettingsShellClient from "./SettingsShellClient";

export default async function SettingsLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ eventId: string }>;
}) {
  const { eventId } = await params;

  return <SettingsShellClient eventId={eventId}>{children}</SettingsShellClient>;
}
