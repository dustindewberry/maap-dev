import DelegateNawClient from "./DelegateNawClient";

export default async function DelegateNawPage({
  params,
}: {
  params: Promise<{ eventId: string; delegateId: string }>;
}) {
  const { eventId, delegateId } = await params;
  return <DelegateNawClient eventId={eventId} delegateId={delegateId} />;
}