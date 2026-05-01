"use client";

import { useEffect, useState } from "react";
import { setAccessToken } from "@/lib/authStore";

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false);

  useEffect(() => {
    (async () => {
      // Try to get access token from refresh cookie
      const res = await fetch("/auth/refresh", {
        method: "POST",
        credentials: "include",
      });

      if (res.ok) {
        const data = await res.json();
        setAccessToken(data.access);
      }

      setReady(true);
    })();
  }, []);

  if (!ready) return <div style={{ padding: 24 }}>Loading…</div>;

  return <>{children}</>;
}
