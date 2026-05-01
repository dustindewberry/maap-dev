export default async function EventIndexPage({
  params,
}: {
  params: Promise<{ eventId: string }>;
}) {
  await params;
  return null;
}