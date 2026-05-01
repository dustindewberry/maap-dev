import { ReactElement } from "react";

export default async function SettingsLayout({
  children,
}: {
  children: React.ReactNode;
}): Promise<ReactElement> {
  return <>{children}</>;
}
