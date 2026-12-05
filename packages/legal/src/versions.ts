/*
 * Stand der Rechtstexte, denen Händler zustimmen. Wer sich registriert, stimmt dem aktuellen
 * Stand zu (legal_acceptances); ändert sich einer, bestätigen Inhaber im Admin neu. Neuer Stand
 * = neues Datum hier und eine Ankündigung nach AGB Abschnitt 11.
 */
export const LEGAL_VERSIONS = {
  /** AGB auf wawisys.com/agb */
  terms: "2026-10-27",
  /** Auftragsverarbeitungsvertrag auf wawisys.com/avv */
  dpa: "2026-10-27",
} as const;

export type LegalDocument = keyof typeof LEGAL_VERSIONS;

/** „2026-10-27“ → „27. Oktober 2026“ */
export function versionLabel(version: string): string {
  return new Intl.DateTimeFormat("de-DE", { dateStyle: "long", timeZone: "UTC" }).format(
    new Date(`${version}T00:00:00Z`),
  );
}

/** Text der Pflicht-Checkbox bei der Registrierung und bei neuen Ständen */
export const ACCEPTANCE_TEXT =
  "Ich akzeptiere die AGB einschließlich des Auftragsverarbeitungsvertrags und bestätige, als Unternehmer zu handeln.";
