"use client";

import { useEffect } from "react";
import { useConsent } from "@wawisys/consent/react";

type Fn = (...args: unknown[]) => void;

/**
 * Registrierung abgeschlossen (K4): Google-Ads-Conversion „signup_completed“ mit Einwilligung in
 * Werbung, Matomo-Ereignis mit Einwilligung in Statistik – je einmal pro Aufruf der Seite.
 */
export function SignupConversion({ sendTo }: { sendTo: string | null }) {
  const { ready, has } = useConsent();
  const ads = ready && has("marketing");
  const stats = ready && has("statistics");
  useEffect(() => {
    if (!ads || !sendTo) return;
    const gtag = (window as unknown as { gtag?: Fn }).gtag;
    gtag?.("event", "conversion", { send_to: sendTo, event_label: "signup_completed" });
  }, [ads, sendTo]);
  useEffect(() => {
    if (!stats) return;
    const w = window as unknown as { _paq?: unknown[][] };
    (w._paq ??= []).push(["trackEvent", "Registrierung", "signup_completed"]);
  }, [stats]);
  return null;
}
