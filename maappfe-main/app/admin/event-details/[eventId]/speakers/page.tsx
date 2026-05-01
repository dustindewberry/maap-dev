import SpeakersClient from "./SpeakersClient";

export default async function SpeakersPage({
  params,
}: {
  params: Promise<{ eventId: string }>;
}) {
  // keep Next 16 signature; data comes from EventShellClient context
  await params;
  return <SpeakersClient />;
}
