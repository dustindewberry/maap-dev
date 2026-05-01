import DescriptionClient from "../DescriptionClient";

export default async function EventDetailsPage({
  params,
}: {
  params: Promise<{ eventId: string }>;
}) {
  // keep Next 16 signature; data comes from EventShellClient context
  await params;
  return <DescriptionClient />;
}