import SponsorsClient from "./SponsorsClient";

export default async function SponsorsPage({
  params,
}: {
  params: Promise<{ eventId: string }>;
}) {
  // keep Next 16 signature; data comes from EventShellClient context
  await params;
  return <SponsorsClient />;
}