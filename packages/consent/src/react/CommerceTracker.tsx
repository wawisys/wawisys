"use client";

import { useEffect } from "react";
import {
  COMMERCE_EVENT,
  dispatchCommerceEvent,
  sendCommerceEvent,
  takeCommerceEvents,
  type CommerceEvent as Event,
  type CommerceService,
} from "../commerce";
import { useConsent } from "./ConsentProvider";

/**
 * Empfänger der E-Commerce-Ereignisse (K3) – einmal im Layout, innerhalb des ConsentProvider.
 * Arbeitet die Warteschlange ab, sobald die Einwilligung gelesen ist; ohne Einwilligung in die
 * Kategorie eines Dienstes bekommt dieser nichts.
 */
export function CommerceTracker({ services }: { services: CommerceService[] }) {
  const { ready, has } = useConsent();
  useEffect(() => {
    if (!ready) return;
    const flush = () => {
      for (const event of takeCommerceEvents()) {
        const key = event.once ? `wws_ce_${event.once}` : null;
        try {
          if (key && localStorage.getItem(key)) continue;
        } catch {
          /* ohne Speicher trotzdem melden – Dienste entdoppeln über die Bestellkennung */
        }
        const sent = sendCommerceEvent(event, services, has);
        try {
          if (key && sent.length > 0) localStorage.setItem(key, "1");
        } catch {
          /* egal */
        }
      }
    };
    flush();
    window.addEventListener(COMMERCE_EVENT, flush);
    return () => window.removeEventListener(COMMERCE_EVENT, flush);
  }, [ready, has, services]);
  return null;
}

/** Ereignis beim Anzeigen einer Seite melden (Artikel angesehen, Kasse begonnen, gekauft) */
export function CommerceEvent({ event }: { event: Event }) {
  const signature = JSON.stringify(event);
  useEffect(() => {
    dispatchCommerceEvent(JSON.parse(signature) as Event);
  }, [signature]);
  return null;
}
