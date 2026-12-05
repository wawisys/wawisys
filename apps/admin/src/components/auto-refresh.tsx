"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

/** Lädt die Seite (Server-Daten) in festem Takt neu, solange sie angezeigt wird. */
export function AutoRefresh({ intervalMs = 1500 }: { intervalMs?: number }) {
  const router = useRouter();
  useEffect(() => {
    const timer = setInterval(() => router.refresh(), intervalMs);
    return () => clearInterval(timer);
  }, [router, intervalMs]);
  return null;
}
