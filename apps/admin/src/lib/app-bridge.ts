import { z } from "zod";

/*
 * Brücke zwischen der Verwaltung und der Seite einer App (Sprint F2, docs/EIGENE-APPS.md). Die App
 * läuft im iFrame auf ihrer eigenen Domain und spricht per postMessage; Gegenstück ist
 * public/app-bridge.js. Alles, was von dort kommt, ist fremde Eingabe.
 */

const id = z.string().min(1).max(64);
const message = z.string().trim().min(1).max(300);

const requestSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("token"), id }),
  z.object({ type: z.literal("navigate"), id, path: z.string().max(500) }),
  z.object({
    type: z.literal("toast"),
    id,
    message,
    tone: z.enum(["success", "danger", "info"]).default("info"),
  }),
  z.object({ type: z.literal("confirm"), id, message }),
  z.object({ type: z.literal("resize"), id, height: z.number().finite() }),
]);

export type BridgeRequest = z.infer<typeof requestSchema>;

/** Nachricht der App; null = nicht für die Brücke oder ungültig */
export function readBridgeRequest(data: unknown): BridgeRequest | null {
  if (typeof data !== "object" || data === null || !("wawisys" in data) || data.wawisys !== 1)
    return null;
  const parsed = requestSchema.safeParse(data);
  return parsed.success ? parsed.data : null;
}

const AREAS =
  /^\/(artikel|lager|einkauf|bestellungen|abos|kunden|bewertungen|medien|inhalte|seo)(\/|$)/;

/** Ziel in der Verwaltung, das eine App öffnen darf: nur Fachbereiche, nie Einstellungen */
export function bridgePath(raw: string): string | null {
  let url: URL;
  try {
    url = new URL(raw, "https://verwaltung.invalid");
  } catch {
    return null;
  }
  if (url.origin !== "https://verwaltung.invalid" || !AREAS.test(url.pathname)) return null;
  return url.pathname + url.search;
}

export const FRAME_MIN = 200;
export const FRAME_MAX = 10_000;

export function frameHeight(height: number): number {
  return Math.round(Math.min(FRAME_MAX, Math.max(FRAME_MIN, height)));
}
