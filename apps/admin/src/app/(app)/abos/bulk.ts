import type { BulkAction } from "@wawisys/db";

/** Massenaktionen im Admin (Sprint S5) */
export const BULK_ACTIONS = {
  shift: "Termin verschieben",
  pause: "Pausieren bis",
  interval: "Intervall (Plan) ändern",
  priceSync: "Preise übernehmen (heutiger Artikelpreis)",
} as const;

/** Aus Formular- oder URL-Feldern; null, wenn etwas fehlt oder nicht passt */
export function parseBulk(values: Record<string, string | undefined>): BulkAction | null {
  switch (values.aktion) {
    case "shift": {
      const days = Number(values.tage);
      return Number.isInteger(days) && days !== 0 && Math.abs(days) <= 90
        ? { action: "shift", days }
        : null;
    }
    case "pause":
      return /^\d{4}-\d{2}-\d{2}$/.test(values.bis ?? "")
        ? { action: "pause", until: values.bis! }
        : null;
    case "interval":
      return /^[0-9a-f-]{36}$/.test(values.plan ?? "")
        ? { action: "interval", planId: values.plan! }
        : null;
    case "priceSync":
      return { action: "priceSync" };
    default:
      return null;
  }
}
