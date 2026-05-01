import SponsorsClient from "./SponsorsClient";
import { ReactElement } from "react";

export default async function SponsorsPage({
  params,
}: {
  params: Promise<{ eventId: string }>;
}): Promise<ReactElement> {
  // keep Next 16 signature; data comes from EventShellClient context
  await params;
  return <SponsorsClient />;
}