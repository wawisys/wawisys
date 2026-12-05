"use client";

import { useEffect } from "react";
import { useConsent } from "@wawisys/consent/react";

type Oaiq = (...args: unknown[]) => void;

interface Props {
  /** Gleiche ID wie das Server-Event der Conversions API (Deduplizierung) */
  eventId: string;
  amount: number;
  currency: string;
  contents: { id: string; name: string; quantity: number }[];
  /** Kategorie des Cookie-Banners, in die eingewilligt sein muss */
  category: string;
}

/**
 * App „ChatGPT Ads“: oaiq("measure", "order_created") auf der Bestellbestätigung – nur mit
 * Einwilligung und je Bestellung nur einmal pro Browser (Neuladen zählt nicht doppelt).
 * Der Pixel-Basiscode kommt aus dem Layout und lädt erst nach der Einwilligung; darum wird
 * hier kurz auf window.oaiq gewartet.
 */
export function OpenAiOrderPixel({ eventId, amount, currency, contents, category }: Props) {
  const { ready, has } = useConsent();
  const granted = ready && has(category);

  useEffect(() => {
    if (!granted) return;
    const key = `wws_oaiq_${eventId}`;
    try {
      if (localStorage.getItem(key)) return;
    } catch {
      /* ohne Speicher trotzdem messen – OpenAI entfernt Doppelte über event_id */
    }
    let tries = 0;
    const timer = window.setInterval(() => {
      const oaiq = (window as unknown as { oaiq?: Oaiq }).oaiq;
      if (typeof oaiq !== "function") {
        if (++tries > 50) window.clearInterval(timer);
        return;
      }
      window.clearInterval(timer);
      oaiq(
        "measure",
        "order_created",
        {
          type: "contents",
          amount,
          currency,
          contents: contents.map((c) => ({ ...c, content_type: "product" })),
        },
        { event_id: eventId },
      );
      try {
        localStorage.setItem(key, "1");
      } catch {
        /* egal */
      }
    }, 200);
    return () => window.clearInterval(timer);
  }, [granted, eventId, amount, currency, contents]);

  return null;
}
