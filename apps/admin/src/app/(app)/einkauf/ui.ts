import type { BadgeTone } from "@wawisys/ui";
import type { PurchaseStatus } from "@wawisys/db";

export const selectClass =
  "block min-h-11 w-full rounded-control border border-border bg-surface px-3 text-base sm:text-sm";

export const STATUS_TONES: Record<PurchaseStatus, BadgeTone> = {
  draft: "neutral",
  ordered: "info",
  partial: "warning",
  done: "brand",
  cancelled: "neutral",
};

const dayFormat = new Intl.DateTimeFormat("de-DE", { dateStyle: "medium", timeZone: "UTC" });

/** „2026-12-28“ → „28.12.2026“ */
export function formatDay(day: string | null): string {
  return day ? dayFormat.format(new Date(`${day}T12:00:00Z`)) : "–";
}
