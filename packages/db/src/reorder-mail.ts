/*
 * KI Automat – Nachbestellen (Sprint M21): Vorlage der Bestellmail mit Platzhaltern, als reine
 * Funktionen. Ohne Firmenvorlage gilt der Standardtext, je Lieferant geht ein eigener Text vor.
 */

export const REORDER_PLACEHOLDERS = {
  anrede: "„Guten Tag Frau Bohne,“ – ohne Ansprechpartner „Guten Tag,“",
  positionen: "Liste der Artikel mit Menge und Artikelnummer beim Lieferanten (Pflicht)",
  nummer: "Nummer der Bestellung, z. B. EK-1005",
  kundennummer: "Deine Kundennummer beim Lieferanten",
  lieferant: "Name des Lieferanten",
  liefertermin: "Erwarteter Liefertermin aus der Lieferzeit",
  firma: "Name deiner Firma",
} as const;
export type ReorderPlaceholder = keyof typeof REORDER_PLACEHOLDERS;

export const REORDER_SUBJECT = "Bestellung {{nummer}} – {{firma}}";
export const REORDER_BODY = `{{anrede}}

hiermit bestellen wir:

{{positionen}}

Unsere Kundennummer: {{kundennummer}}
Erwarteter Liefertermin: {{liefertermin}}

Die Bestellung finden Sie auch als PDF im Anhang. Bitte bestätigen Sie uns die Bestellung und den Liefertermin.

Viele Grüße
{{firma}}`;

export const REORDER_SUBJECT_MAX = 150;
export const REORDER_BODY_MAX = 5000;

const TOKEN = /\{\{\s*([^{}]*?)\s*\}\}/g;

/** Fehler der Vorlage auf Deutsch; null = in Ordnung. Leer ist erlaubt (Standard gilt). */
export function reorderTemplateProblem(subject: string, body: string): string | null {
  if (subject.length > REORDER_SUBJECT_MAX)
    return `Der Betreff darf höchstens ${REORDER_SUBJECT_MAX} Zeichen haben.`;
  if (body.length > REORDER_BODY_MAX)
    return `Der Text darf höchstens ${REORDER_BODY_MAX} Zeichen haben.`;
  if (/[\r\n]/.test(subject)) return "Der Betreff darf nur eine Zeile haben.";
  for (const [token, name] of [...subject.matchAll(TOKEN), ...body.matchAll(TOKEN)])
    if (!Object.hasOwn(REORDER_PLACEHOLDERS, name!))
      return `Den Platzhalter ${token} gibt es nicht.`;
  if (/\{\{\s*positionen\s*\}\}/.test(subject))
    return "{{positionen}} gehört in den Text, nicht in den Betreff.";
  if (body.trim() && !/\{\{\s*positionen\s*\}\}/.test(body))
    return "Im Text fehlt {{positionen}} – sonst steht nicht darin, was bestellt wird.";
  return null;
}

export interface ReorderMailData {
  number: string;
  company: string;
  supplier: string;
  contactName: string;
  customerNumber: string;
  /** Schon formatiert, z. B. „12.01.2027“; leer = unbekannt */
  expected: string;
  lines: { quantity: number; title: string; sku: string; supplierSku: string }[];
}

/** Eine Zeile je Position, z. B. „20 × RN-500 Kaffee (unsere Art.-Nr. KAFFEE-1)“ */
export const reorderLine = (l: ReorderMailData["lines"][number]) =>
  `${l.quantity} × ${l.supplierSku ? `${l.supplierSku} ` : ""}${l.title} (unsere Art.-Nr. ${l.sku})`;

/** Platzhalter einsetzen. Zeilen, deren Platzhalter alle leer sind, fallen weg. */
export function fillReorderTemplate(
  template: { subject: string; body: string },
  data: ReorderMailData,
): { subject: string; body: string } {
  const values: Record<ReorderPlaceholder, string> = {
    anrede: data.contactName ? `Guten Tag ${data.contactName},` : "Guten Tag,",
    positionen: data.lines.map(reorderLine).join("\n"),
    nummer: data.number,
    kundennummer: data.customerNumber,
    lieferant: data.supplier,
    liefertermin: data.expected,
    firma: data.company,
  };
  const fill = (text: string) =>
    text.replace(TOKEN, (token, name: string) =>
      Object.hasOwn(values, name) ? values[name as ReorderPlaceholder] : token,
    );
  const body = (template.body.trim() || REORDER_BODY)
    .replace(/\r\n/g, "\n")
    .split("\n")
    .filter((line) => {
      const names = [...line.matchAll(TOKEN)].map((m) => m[1] as ReorderPlaceholder);
      return names.length === 0 || names.some((n) => values[n] !== "");
    })
    .map(fill)
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  const subject = fill(template.subject.trim() || REORDER_SUBJECT)
    .replace(/\s+/g, " ")
    .trim();
  return { subject, body };
}
