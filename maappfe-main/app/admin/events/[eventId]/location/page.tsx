export default async function LocationPage({
  params,
}: {
  params: Promise<{ eventId: string }>;
}) {
  const { eventId } = await params;

  return (
    <div className="rounded-xl border bg-white p-6">
      <h2 className="text-lg font-semibold text-gray-900">Location</h2>
      <p className="mt-2 text-sm text-gray-700">
        Event ID: <span className="font-mono">{eventId}</span>
      </p>
      <p className="mt-4 text-sm text-gray-700">
        Placeholder for venue address + map.
      </p>
    </div>
  );
}