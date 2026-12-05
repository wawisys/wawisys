import { isPlanId, planOf } from "@wawisys/db";

export const day = (d: Date | null) =>
  d ? d.toLocaleDateString("de-DE", { dateStyle: "medium", timeZone: "Europe/Berlin" }) : "–";

export const dayTime = (d: Date | null) =>
  d
    ? d.toLocaleString("de-DE", {
        dateStyle: "medium",
        timeStyle: "short",
        timeZone: "Europe/Berlin",
      })
    : "–";

const TARIF_STATUS: Record<string, string> = {
  pending: "offen",
  active: "aktiv",
  suspended: "Zahlung offen",
  cancelled: "gekündigt",
  expired: "abgelaufen",
};

export function tarifText(plan: string, tarif: string | null, status: string | null): string {
  if (plan === "internal") return "intern";
  if (!tarif) return "ohne Tarif";
  const name = isPlanId(tarif) ? planOf(tarif).name : tarif;
  return `${name} (${TARIF_STATUS[status ?? ""] ?? status})`;
}
