import type { ConsentLogRow } from "./types";

/** CSV (Semikolon, UTF-8 mit BOM) für den Export im Admin. */
export function consentLogToCsv(rows: ConsentLogRow[]): string {
  const esc = (v: unknown) => {
    const s = String(v ?? "");
    // Formeln in Tabellenprogrammen entschärfen (=, +, -, @ am Anfang)
    const safe = /^[=+\-@]/.test(s) ? `'${s}` : s;
    return /[;"\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
  };
  const head = [
    "zeitpunkt_utc",
    "consent_id",
    "version",
    "aktion",
    "kategorien",
    "ip_gekuerzt",
    "ua_hash",
    "seite",
  ];
  const lines = rows.map((r) =>
    [
      r.createdAt.toISOString(),
      r.consentId,
      r.version,
      r.method,
      JSON.stringify(r.categories),
      r.ipAnon,
      r.uaHash,
      r.path,
    ]
      .map(esc)
      .join(";"),
  );
  return "\ufeff" + [head.join(";"), ...lines].join("\n");
}
