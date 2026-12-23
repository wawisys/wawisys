import type { InvoiceData } from "./invoice-rules.js";

/*
 * DATEV-Export (Sprint H2): Buchungsstapel im DATEV-Format „EXTF“ (Version 700, Kategorie 21,
 * Formatversion 13), wie ihn DATEV Rechnungswesen und Steuerberater einlesen. Je Rechnung und
 * Steuersatz eine Buchung: Debitor (Soll) an Erlöskonto, Bruttobetrag. Die Erlöskonten sind
 * Automatikkonten – DATEV rechnet die Umsatzsteuer selbst heraus, ein BU-Schlüssel entfällt.
 * Gutschriften (C8) buchen umgekehrt: Haben-Kennzeichen „H“, Betrag positiv.
 * Reine Funktionen; Laden und Ausliefern stehen in queries/accounting.ts bzw. im Admin.
 */

export type Chart = "SKR03" | "SKR04";
export type DebtorMode = "collective" | "customer";

export interface AccountingSettings {
  consultantNumber: number;
  clientNumber: number;
  chart: Chart;
  accountLength: number;
  fiscalYearStart: number;
  debtorMode: DebtorMode;
  collectiveDebtor: number;
  revenueAccounts: Record<string, number>;
}

/** Erlöskonten-Vorschlag je Kontenrahmen („0“ = Kleinunternehmer nach § 19 UStG) */
export const REVENUE_ACCOUNTS: Record<Chart, Record<string, number>> = {
  SKR03: { "19": 8400, "7": 8300, "0": 8195 },
  SKR04: { "19": 4400, "7": 4300, "0": 4185 },
};

export const RATE_LABELS: Record<string, string> = {
  "19": "19 % Umsatzsteuer",
  "7": "7 % Umsatzsteuer",
  "0": "Kleinunternehmer (§ 19 UStG)",
};

export function defaultAccountingSettings(
  chart: Chart = "SKR03",
): Omit<AccountingSettings, "consultantNumber" | "clientNumber"> {
  return {
    chart,
    accountLength: 4,
    fiscalYearStart: 1,
    debtorMode: "collective",
    collectiveDebtor: 10000,
    revenueAccounts: { ...REVENUE_ACCOUNTS[chart] },
  };
}

/** Debitoren haben eine Stelle mehr als Sachkonten: bei Länge 4 also 10000–69999 */
export function debtorRange(accountLength: number): { min: number; max: number } {
  const min = 10 ** accountLength;
  return { min, max: 7 * min - 1 };
}

/** Prüft die Einstellungen über die Feldgrenzen hinaus; leere Liste = in Ordnung */
export function accountingProblems(s: AccountingSettings): string[] {
  const problems: string[] = [];
  const { min, max } = debtorRange(s.accountLength);
  if (s.collectiveDebtor < min || s.collectiveDebtor > max) {
    problems.push(`Sammeldebitor: bei ${s.accountLength}-stelligen Sachkonten ${min}–${max}.`);
  }
  if (s.debtorMode === "customer" && s.accountLength !== 4) {
    problems.push(
      "Kundennummer als Debitor geht nur mit 4-stelligen Sachkonten (Kundennummern ab 10001).",
    );
  }
  for (const [rate, account] of Object.entries(s.revenueAccounts)) {
    if (String(account).length !== s.accountLength) {
      problems.push(
        `Erlöskonto für ${RATE_LABELS[rate] ?? `${rate} %`}: ${s.accountLength} Stellen.`,
      );
    }
  }
  return problems;
}

/* ---------------- Zeitraum ---------------- */

export interface Period {
  /** JJJJ-MM-TT, beide einschließlich */
  from: string;
  to: string;
}

/** Beginn des Wirtschaftsjahres, in dem `date` (JJJJ-MM-TT) liegt */
export function fiscalYearBegin(date: string, startMonth: number): string {
  const [y, m] = date.split("-").map(Number) as [number, number];
  const year = m >= startMonth ? y : y - 1;
  return `${year}-${String(startMonth).padStart(2, "0")}-01`;
}

/** Ein Stapel darf nicht über das Wirtschaftsjahr hinausgehen (DATEV lehnt ihn sonst ab) */
export function periodProblem(period: Period, startMonth: number): string | null {
  if (period.from > period.to) return "Das Ende liegt vor dem Anfang.";
  if (fiscalYearBegin(period.from, startMonth) !== fiscalYearBegin(period.to, startMonth)) {
    return "Der Zeitraum geht über das Wirtschaftsjahr hinaus – bitte teilen.";
  }
  return null;
}

/* ---------------- Buchungen ---------------- */

export interface DatevInvoice {
  displayNumber: string;
  issuedAt: Date;
  data: InvoiceData;
  /** Kundennummer, falls die Bestellung einem Kunden zugeordnet ist */
  customerNumber: number | null;
}

export interface DatevBooking {
  /** Brutto in Cent */
  amount: number;
  debtor: number;
  revenueAccount: number;
  /** JJJJ-MM-TT */
  date: string;
  document: string;
  text: string;
  /** JJJJ-MM-TT */
  serviceDate: string | null;
  /** Gutschrift (C8): Haben statt Soll – Debitor entlastet, Erlös gemindert, Betrag positiv */
  credit?: boolean;
}

export class DatevError extends Error {}

const berlinDate = (d: Date) => d.toLocaleDateString("sv-SE", { timeZone: "Europe/Berlin" });

const partyName = (data: InvoiceData) => data.buyer.company?.trim() || data.buyer.name;

/** Je Rechnung und Steuersatz eine Buchung; Rechnungen ohne Betrag fallen weg */
export function datevBookings(invoices: DatevInvoice[], s: AccountingSettings): DatevBooking[] {
  const missing = new Set<string>();
  const bookings: DatevBooking[] = [];
  const { min, max } = debtorRange(s.accountLength);
  for (const invoice of invoices) {
    const { data } = invoice;
    const customerDebtor =
      s.debtorMode === "customer" &&
      invoice.customerNumber !== null &&
      invoice.customerNumber >= min &&
      invoice.customerNumber <= max
        ? invoice.customerNumber
        : null;
    for (const group of data.taxGroups) {
      if (group.gross === 0) continue;
      const key = data.smallBusiness ? "0" : String(group.rate);
      const account = s.revenueAccounts[key];
      if (!account) {
        missing.add(key);
        continue;
      }
      bookings.push({
        amount: group.gross,
        debtor: customerDebtor ?? s.collectiveDebtor,
        revenueAccount: account,
        date: berlinDate(invoice.issuedAt),
        document: invoice.displayNumber,
        text: data.creditNote
          ? `${partyName(data)} GS zu ${data.creditNote.invoiceNumber}`
          : `${partyName(data)} Best. ${data.orderNumber}`,
        serviceDate: data.deliveryDate || null,
        ...(data.creditNote ? { credit: true } : {}),
      });
    }
  }
  if (missing.size > 0) {
    const labels = [...missing].map((k) => RATE_LABELS[k] ?? `${k} %`);
    throw new DatevError(
      `Kein Erlöskonto für ${labels.join(", ")} – bitte unter Buchhaltung ergänzen.`,
    );
  }
  return bookings;
}

/* ---------------- Datei ---------------- */

const COLUMNS = [
  "Umsatz (ohne Soll/Haben-Kz)",
  "Soll/Haben-Kennzeichen",
  "WKZ Umsatz",
  "Kurs",
  "Basis-Umsatz",
  "WKZ Basis-Umsatz",
  "Konto",
  "Gegenkonto (ohne BU-Schlüssel)",
  "BU-Schlüssel",
  "Belegdatum",
  "Belegfeld 1",
  "Belegfeld 2",
  "Skonto",
  "Buchungstext",
  "Postensperre",
  "Diverse Adressnummer",
  "Geschäftspartnerbank",
  "Sachverhalt",
  "Zinssperre",
  "Beleglink",
  ...Array.from({ length: 8 }, (_, i) => [
    `Beleginfo - Art ${i + 1}`,
    `Beleginfo - Inhalt ${i + 1}`,
  ]).flat(),
  "KOST1 - Kostenstelle",
  "KOST2 - Kostenstelle",
  "Kost-Menge",
  "EU-Land u. UStID (Bestimmung)",
  "EU-Steuersatz (Bestimmung)",
  "Abw. Versteuerungsart",
  "Sachverhalt L+L",
  "Funktionsergänzung L+L",
  "BU 49 Hauptfunktionstyp",
  "BU 49 Hauptfunktionsnummer",
  "BU 49 Funktionsergänzung",
  ...Array.from({ length: 20 }, (_, i) => [
    `Zusatzinformation - Art ${i + 1}`,
    `Zusatzinformation - Inhalt ${i + 1}`,
  ]).flat(),
  "Stück",
  "Gewicht",
  "Zahlweise",
  "Forderungsart",
  "Veranlagungsjahr",
  "Zugeordnete Fälligkeit",
  "Skontotyp",
  "Auftragsnummer",
  "Buchungstyp",
  "USt-Schlüssel (Anzahlungen)",
  "EU-Mitgliedstaat (Anzahlungen)",
  "Sachverhalt L+L (Anzahlungen)",
  "EU-Steuersatz (Anzahlungen)",
  "Erlöskonto (Anzahlungen)",
  "Herkunft-Kz",
  "Buchungs GUID",
  "KOST-Datum",
  "SEPA-Mandatsreferenz",
  "Skontosperre",
  "Gesellschaftername",
  "Beteiligtennummer",
  "Identifikationsnummer",
  "Zeichnernummer",
  "Postensperre bis",
  "Bezeichnung SoBil-Sachverhalt",
  "Kennzeichen SoBil-Buchung",
  "Festschreibung",
  "Leistungsdatum",
  "Datum Zuord. Steuerperiode",
  "Fälligkeit",
  "Generalumkehr (GU)",
  "Steuersatz",
  "Land",
  "Abrechnungsreferenz",
  "BVV-Position",
  "EU-Mitgliedstaat u. UStID (Ursprung)",
  "EU-Steuersatz (Ursprung)",
  "Abw. Skontokonto",
];

/** Text in Anführungszeichen, ohne Zeilenumbrüche, gekürzt auf `max` Zeichen */
function quoted(value: string, max?: number): string {
  let v = value.replace(/[\r\n\t]+/g, " ").trim();
  if (max) v = v.slice(0, max);
  return `"${v.replace(/"/g, '""')}"`;
}

const digits = (date: string) => date.replaceAll("-", "");
/** JJJJ-MM-TT → TTMM bzw. TTMMJJJJ */
const ddmm = (date: string) => date.slice(8, 10) + date.slice(5, 7);
const ddmmyyyy = (date: string) => ddmm(date) + date.slice(0, 4);
const amount = (cents: number) => (cents / 100).toFixed(2).replace(".", ",");

/** Zeitstempel JJJJMMTTHHMMSSFFF in Berliner Zeit */
function stamp(now: Date): string {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-GB", {
      timeZone: "Europe/Berlin",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23",
    })
      .formatToParts(now)
      .map((p) => [p.type, p.value]),
  );
  const ms = String(now.getUTCMilliseconds()).padStart(3, "0");
  return `${parts.year}${parts.month}${parts.day}${parts.hour}${parts.minute}${parts.second}${ms}`;
}

/** Buchungsstapel als Text (CRLF); `encodeWindows1252` macht daraus die Datei */
export function buildDatevCsv(
  bookings: DatevBooking[],
  s: AccountingSettings,
  period: Period,
  now: Date = new Date(),
): string {
  const month = period.from.slice(0, 7) === period.to.slice(0, 7);
  const label = month
    ? `wawisys Rechnungen ${period.from.slice(5, 7)}/${period.from.slice(0, 4)}`
    : "wawisys Rechnungen";
  const header = [
    '"EXTF"',
    "700",
    "21",
    '"Buchungsstapel"',
    "13",
    stamp(now),
    "",
    '"RE"',
    '"wawisys"',
    '""',
    String(s.consultantNumber),
    String(s.clientNumber),
    digits(fiscalYearBegin(period.from, s.fiscalYearStart)),
    String(s.accountLength),
    digits(period.from),
    digits(period.to),
    quoted(label, 30),
    '""',
    "1",
    "0",
    "0",
    '"EUR"',
    "",
    '""',
    "",
    "",
    `"${s.chart.slice(3)}"`,
    "",
    "",
    '""',
    '""',
  ];
  const rows = bookings.map((b) => {
    const row: string[] = Array.from({ length: COLUMNS.length }, () => "");
    row[0] = amount(b.amount);
    row[1] = b.credit ? '"H"' : '"S"';
    row[2] = '"EUR"';
    row[6] = String(b.debtor);
    row[7] = String(b.revenueAccount);
    row[8] = '""';
    row[9] = ddmm(b.date);
    row[10] = quoted(b.document, 36);
    row[13] = quoted(b.text, 60);
    row[113] = "0";
    row[114] = b.serviceDate ? ddmmyyyy(b.serviceDate) : "";
    return row.join(";");
  });
  return [header.join(";"), COLUMNS.join(";"), ...rows].join("\r\n") + "\r\n";
}

/** DATEV-Dateiname, z. B. EXTF_Buchungsstapel_20261101_20261130.csv */
export function datevFileName(period: Period): string {
  return `EXTF_Buchungsstapel_${digits(period.from)}_${digits(period.to)}.csv`;
}

/* ---------------- Zeichensatz ---------------- */

/** Windows-1252: 0x80–0x9F belegt mit €, Anführungszeichen, Strichen … */
const CP1252_HIGH: Record<number, number> = {
  0x20ac: 0x80,
  0x201a: 0x82,
  0x0192: 0x83,
  0x201e: 0x84,
  0x2026: 0x85,
  0x2020: 0x86,
  0x2021: 0x87,
  0x02c6: 0x88,
  0x2030: 0x89,
  0x0160: 0x8a,
  0x2039: 0x8b,
  0x0152: 0x8c,
  0x017d: 0x8e,
  0x2018: 0x91,
  0x2019: 0x92,
  0x201c: 0x93,
  0x201d: 0x94,
  0x2022: 0x95,
  0x2013: 0x96,
  0x2014: 0x97,
  0x02dc: 0x98,
  0x2122: 0x99,
  0x0161: 0x9a,
  0x203a: 0x9b,
  0x0153: 0x9c,
  0x017e: 0x9e,
  0x0178: 0x9f,
};

/** Text als Windows-1252; was es dort nicht gibt, wird zu „?“ */
export function encodeWindows1252(text: string): Uint8Array {
  const out: number[] = [];
  for (const ch of text.normalize("NFC")) {
    const code = ch.codePointAt(0)!;
    if (code < 0x80 || (code >= 0xa0 && code <= 0xff)) out.push(code);
    else out.push(CP1252_HIGH[code] ?? 0x3f);
  }
  return Uint8Array.from(out);
}
