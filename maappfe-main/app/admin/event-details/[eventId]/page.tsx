import DescriptionClient from "./DescriptionClient";

export default async function EventIndexPage({
  params,
}: {
  params: Promise<{ eventId: string }>;
}) {
  // keep Next 16 signature; data comes from EventShellClient context
  await params;
  return <DescriptionClient />;
}