import type { ImportProblem, SubscriptionImportItem, SubscriptionImportLine } from "@wawisys/db";
import { berlinDay, MAX_INTERVAL_COUNT, type IntervalUnit } from "@wawisys/db/subscriptions";
import type { SubscriptionMapping, SubscriptionSource } from "./subscription-fields.js";

/*
 * Abo-Umzug (Sprint S9, Schritt 4): Tabelle aus Seal, Recharge, Appstle oder Stripe in Abos
 * umwandeln. Zeilen mit gleicher Abo-Nummer sind Positionen desselben Abos. Beendete Abos ziehen
 * nicht um; was sich nicht lesen lässt, steht mit Zeilennummer in `problems`.
 */

export interface BuiltSubscriptions {
  items: SubscriptionImportItem[];
  /** Beendete oder gekündigte Abos in der Datei */
  skipped: number;
  problems: ImportProblem[];
}

const UNITS: [RegExp, IntervalUnit][] = [
  [/^(d|day|days|daily|tag|tage|tagen|täglich|taeglich)$/, "day"],
  [/^(w|wk|week|weeks|weekly|woche|wochen|wöchentlich|woechentlich)$/, "week"],
  [/^(m|mo|month|months|monthly|monat|monate|monaten|monatlich)$/, "month"],
  [/^(y|yr|year|years|yearly|annual|annually|jahr|jahre|jahren|jährlich|jaehrlich)$/, "year"],
];

function unitOf(word: string): IntervalUnit | null {
  const w = word.toLowerCase().replace(/[^a-zäöü]/g, "");
  return UNITS.find(([re]) => re.test(w))?.[1] ?? null;
}

/** „month“, „2 weeks“, „every 2 months“, „alle 4 Wochen“, „P2W“ + optionale Anzahl-Spalte */
export function parseInterval(
  unitText: string,
  countText: string,
): { unit: IntervalUnit; count: number } | null {
  const text = unitText.trim().toLowerCase();
  let unit: IntervalUnit | null;
  let count: number | null = null;
  const iso = /^p(\d+)([dwmy])$/.exec(text);
  if (iso) {
    count = Number(iso[1]);
    unit = unitOf(iso[2]!);
  } else {
    const m = /(\d+)\s*([a-zäöü]+)/.exec(text);
    if (m) {
      count = Number(m[1]);
      unit = unitOf(m[2]!);
    } else {
      unit = unitOf(text.split(/\s+/).at(-1) ?? "");
    }
  }
  if (!unit) return null;
  const fromColumn = countText.trim() ? Number(countText.trim().replace(",", ".")) : null;
  const n = fromColumn ?? count ?? 1;
  if (!Number.isInteger(n) || n < 1 || n > MAX_INTERVAL_COUNT[unit]) return null;
  return { unit, count: n };
}

/** Kalendertag „JJJJ-MM-TT“; ISO mit Uhrzeit zählt in Berliner Zeit, sonst „TT.MM.JJJJ“ */
export function parseDay(text: string): string | null {
  const t = text.trim();
  if (!t) return null;
  const de = /^(\d{1,2})\.(\d{1,2})\.(\d{4})/.exec(t);
  if (de) return `${de[3]}-${de[2]!.padStart(2, "0")}-${de[1]!.padStart(2, "0")}`;
  const iso =
    /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::\d{2}(?:\.\d+)?)?\s*(Z|[+-]\d{2}:?\d{2}|UTC)?)?$/i.exec(
      t,
    );
  if (!iso) return null;
  if (iso[4] && iso[6]) {
    const zone = iso[6].toUpperCase() === "UTC" ? "Z" : iso[6];
    const date = new Date(`${iso[1]}-${iso[2]}-${iso[3]}T${iso[4]}:${iso[5]}:00${zone}`);
    return Number.isNaN(date.getTime()) ? null : berlinDay(date);
  }
  return `${iso[1]}-${iso[2]}-${iso[3]}`;
}

/** „19,99“, „19.99“, „€ 19.99“, „1.234,56 EUR“ → Cent */
export function parsePrice(text: string): number | null {
  let t = text.replace(/[^\d,.-]/g, "");
  if (!t) return null;
  if (t.includes(",") && t.includes(".")) {
    // Das letzte Zeichen von beiden ist das Dezimalzeichen
    t =
      t.lastIndexOf(",") > t.lastIndexOf(".")
        ? t.replace(/\./g, "").replace(",", ".")
        : t.replace(/,/g, "");
  } else {
    t = t.replace(",", ".");
  }
  const value = Number(t);
  if (!Number.isFinite(value) || value < 0) return null;
  return Math.round(value * 100);
}

const ACTIVE = new Set(["active", "aktiv", "läuft", "laeuft", "trialing", "pastdue", "unpaid", ""]);
const PAUSED = new Set(["paused", "pausiert", "onhold", "pause"]);

function statusOf(text: string): "active" | "paused" | "ended" | null {
  const s = text.toLowerCase().replace(/[^a-zäöü]/g, "");
  if (ACTIVE.has(s)) return "active";
  if (PAUSED.has(s)) return "paused";
  if (
    /^(cancel+ed|expired|ended|inactive|failed|incomplete|incompleteexpired|gekündigt|gekuendigt|beendet|abgelaufen)$/.test(
      s,
    )
  )
    return "ended";
  return null;
}

/** Ländername oder Code → ISO-Code (nur die gängigen Namen; wawisys prüft danach das Lieferland) */
const COUNTRY_NAMES: Record<string, string> = {
  deutschland: "DE",
  germany: "DE",
  österreich: "AT",
  oesterreich: "AT",
  austria: "AT",
  schweiz: "CH",
  switzerland: "CH",
  niederlande: "NL",
  netherlands: "NL",
  belgien: "BE",
  belgium: "BE",
  luxemburg: "LU",
  luxembourg: "LU",
  frankreich: "FR",
  france: "FR",
  italien: "IT",
  italy: "IT",
  spanien: "ES",
  spain: "ES",
  dänemark: "DK",
  denmark: "DK",
  polen: "PL",
  poland: "PL",
};

function countryOf(text: string): string {
  const t = text.trim();
  if (!t) return "";
  if (/^[a-z]{2}$/i.test(t)) return t.toUpperCase();
  return COUNTRY_NAMES[t.toLowerCase()] ?? t;
}

/** Mollie-Kennungen nur mit dem richtigen Präfix */
const mollieId = (text: string, prefix: string) =>
  new RegExp(`^${prefix}_[A-Za-z0-9]+$`).test(text.trim()) ? text.trim() : null;

/**
 * Tabelle → Abos. `rows` ohne Kopfzeile; Zeilennummern in Meldungen zählen die Kopfzeile mit
 * (wie in Excel).
 */
export function buildSubscriptions(
  rows: string[][],
  mapping: SubscriptionMapping,
  source: SubscriptionSource | null,
): BuiltSubscriptions {
  const cell = (row: string[], field: keyof SubscriptionMapping) => {
    const index = mapping[field];
    return index === undefined ? "" : (row[index] ?? "").trim();
  };
  const problems: ImportProblem[] = [];
  const groups = new Map<string, { first: number; rows: [number, string[]][] }>();
  for (const [i, row] of rows.entries()) {
    const line = i + 2;
    const id = cell(row, "id");
    if (!id) {
      problems.push({ row: line, message: "Abo-Nummer fehlt." });
      continue;
    }
    const group = groups.get(id) ?? { first: line, rows: [] };
    group.rows.push([line, row]);
    groups.set(id, group);
  }

  const items: SubscriptionImportItem[] = [];
  let skipped = 0;
  for (const [id, group] of groups) {
    const [line, head] = group.rows[0]!;
    const problem = (message: string) => problems.push({ row: line, message });
    const status = statusOf(cell(head, "status"));
    if (status === "ended") {
      skipped++;
      continue;
    }
    if (!status) {
      problem(`Status „${cell(head, "status")}“ ist unbekannt.`);
      continue;
    }
    const email = cell(head, "email").toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      problem(email ? `E-Mail „${email}“ ist ungültig.` : "E-Mail fehlt.");
      continue;
    }
    const interval = parseInterval(cell(head, "intervalUnit"), cell(head, "intervalCount"));
    if (!interval) {
      problem(
        cell(head, "intervalUnit")
          ? `Intervall „${cell(head, "intervalUnit")} ${cell(head, "intervalCount")}“ lässt sich nicht lesen.`
          : "Intervall fehlt.",
      );
      continue;
    }
    const nextText = cell(head, "nextDate");
    const nextDay = parseDay(nextText);
    if (nextText && !nextDay) {
      problem(`Datum „${nextText}“ lässt sich nicht lesen (erwartet JJJJ-MM-TT oder TT.MM.JJJJ).`);
      continue;
    }
    const startedDay = parseDay(cell(head, "startedAt"));

    const lines: SubscriptionImportLine[] = [];
    let broken = false;
    for (const [rowLine, row] of group.rows) {
      const sku = cell(row, "sku") || null;
      const product = cell(row, "product") || null;
      if (!sku && !product) {
        problems.push({ row: rowLine, message: "SKU bzw. Artikel fehlt." });
        broken = true;
        break;
      }
      const quantityText = cell(row, "quantity");
      const quantity = quantityText ? Number(quantityText.replace(",", ".")) : 1;
      const priceText = cell(row, "price");
      const price = priceText ? parsePrice(priceText) : null;
      if (priceText && price === null) {
        problems.push({ row: rowLine, message: `Preis „${priceText}“ lässt sich nicht lesen.` });
        broken = true;
        break;
      }
      // Gleiche SKU zweimal im selben Abo: Mengen zusammenzählen
      const same = lines.find((l) => l.sku === sku && l.product === product);
      if (same) same.quantity += quantity;
      else lines.push({ sku, product, quantity, price });
    }
    if (broken) continue;

    const customerId = mollieId(cell(head, "mollieCustomerId"), "cst");
    const mandateId = mollieId(cell(head, "mollieMandateId"), "mdt");
    if (cell(head, "mollieMandateId") && (!mandateId || !customerId)) {
      problem(
        mandateId
          ? "Mollie-Mandat ohne Mollie-Kunde (cst_…) – bitte beide Spalten zuordnen."
          : `Mollie-Mandat „${cell(head, "mollieMandateId")}“ ist ungültig (erwartet mdt_…).`,
      );
      continue;
    }

    const name =
      cell(head, "name") ||
      [cell(head, "firstName"), cell(head, "lastName")].filter(Boolean).join(" ");
    items.push({
      ref: `${source ?? "csv"}:${id}`,
      row: group.first,
      email,
      status,
      address: {
        name,
        company: cell(head, "company") || undefined,
        street: cell(head, "street"),
        street2: cell(head, "street2") || undefined,
        postalCode: cell(head, "postalCode"),
        city: cell(head, "city"),
        country: countryOf(cell(head, "country")),
      },
      nextDay,
      startedAt: startedDay ? new Date(`${startedDay}T12:00:00Z`) : null,
      intervalUnit: interval.unit,
      intervalCount: interval.count,
      lines,
      mollie: customerId && mandateId ? { customerId, mandateId } : null,
    });
  }
  return { items, skipped, problems };
}
