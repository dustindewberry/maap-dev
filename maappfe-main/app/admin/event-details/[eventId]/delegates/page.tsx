import DelegatesClient from "./DelegatesClient";

export default async function DelegatesPage({
  params,
}: {
  params: Promise<{ eventId: string }>;
}) {
  // We don't need eventId here because data comes from EventShellClient context,
  // but we keep the correct Next 16 signature.
  await params;
  return <DelegatesClient />;
}