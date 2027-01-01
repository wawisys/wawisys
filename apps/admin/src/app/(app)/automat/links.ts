import type { AutomationRun } from "@wawisys/db";

/*
 * Befristete Rabatte und Rabattaktionen stehen unter „Rabattcodes“ → „Rabattaktionen“ (Len, 01.01.),
 * MHD-Angebote und Restposten im KI Automat.
 */
export const PROMOTIONS = "/kunden/rabattcodes/aktionen";

type Run = Pick<AutomationRun, "id" | "kind">;

export const runHref = (run: Run) =>
  run.kind === "sale" ? `${PROMOTIONS}/${run.id}` : `/automat/lauf/${run.id}`;

export const bannerHref = (run: Run) =>
  `${run.kind === "sale" ? runHref(run) : "/automat/banner"}#banner-${run.id}`;
