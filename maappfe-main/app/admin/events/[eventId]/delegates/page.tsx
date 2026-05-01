import DelegatesClient from "./DelegatesClient";
import { ReactElement } from "react";

export default async function DelegatesPage({
  params,
}: {
  params: Promise<{ eventId: string }>;
}): Promise<ReactElement> {
  // We don't need eventId here because data comes from EventShellClient context,
  // but we keep the correct Next 16 signature.
  await params;
  return <DelegatesClient />;
}