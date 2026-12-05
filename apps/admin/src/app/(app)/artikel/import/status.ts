/** Anzeige der Job-Zustände eines Imports */
export const STATUS = {
  draft: { label: "Zuordnung offen", tone: "neutral" },
  queued: { label: "wartet", tone: "info" },
  running: { label: "läuft", tone: "info" },
  done: { label: "fertig", tone: "brand" },
  failed: { label: "fehlgeschlagen", tone: "danger" },
} as const;
