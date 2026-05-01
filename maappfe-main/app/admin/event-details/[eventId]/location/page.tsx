import LocationClient from "./LocationClient";

export default async function LocationPage({
  params,
}: {
  params: Promise<{ eventId: string }>;
}) {
  // keep Next 16 signature; data comes from EventShellClient context
  await params;
  return <LocationClient />;
}