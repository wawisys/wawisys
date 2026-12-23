import { describe, expect, it } from "vitest";
import {
  accountingProblems,
  buildDatevCsv,
  datevBookings,
  DatevError,
  datevFileName,
  defaultAccountingSettings,
  encodeWindows1252,
  fiscalYearBegin,
  periodProblem,
  type AccountingSettings,
  type DatevInvoice,
} from "./datev.js";
import { sample } from "./e-invoice.test.js";
import { taxGroups } from "./order-rules.js";

const settings = (over: Partial<AccountingSettings> = {}): AccountingSettings => ({
  consultantNumber: 29098,
  clientNumber: 55003,
  ...defaultAccountingSettings(),
  ...over,
});

const invoice = (over: Partial<DatevInvoice> = {}): DatevInvoice => ({
  displayNumber: "RE-00042",
  // 23:30 Uhr UTC am 30.11. ist in Berlin schon der 1.12.
  issuedAt: new Date("2026-11-30T23:30:00Z"),
  data: sample(),
  customerNumber: 10007,
  ...over,
});

const period = { from: "2026-12-01", to: "2026-12-31" };
const now = new Date("2027-01-05T09:15:30.123Z");

/** Zeile in Felder zerlegen (Anführungszeichen beachten) */
function fields(line: string): string[] {
  const out: string[] = [];
  let cur = "";
  let q = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (c === '"') {
      if (q && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else q = !q;
    } else if (c === ";" && !q) {
      out.push(cur);
      cur = "";
    } else cur += c;
  }
  out.push(cur);
  return out;
}

describe("DATEV-Buchungsstapel", () => {
  it("Kopfzeile nach EXTF 700, Kategorie 21", () => {
    const csv = buildDatevCsv([], settings({ fiscalYearStart: 7 }), period, now);
    const [head] = csv.split("\r\n");
    expect(head!.startsWith('"EXTF";700;21;"Buchungsstapel";13;20270105101530123;;"RE";')).toBe(
      true,
    );
    const f = fields(head!);
    expect(f).toHaveLength(31);
    expect(f.slice(10, 16)).toEqual(["29098", "55003", "20260701", "4", "20261201", "20261231"]);
    expect(f[16]).toBe("wawisys Rechnungen 12/2026");
    expect(f[18]).toBe("1"); // Finanzbuchführung
    expect(f[20]).toBe("0"); // nicht festgeschrieben
    expect(f[21]).toBe("EUR");
    expect(f[26]).toBe("03");
    expect(buildDatevCsv([], settings({ chart: "SKR04" }), period, now)).toContain(';"04";');
  });

  it("Spaltenzeile und Datenzeilen mit 125 Feldern, CRLF", () => {
    const s = settings();
    const csv = buildDatevCsv(datevBookings([invoice()], s), s, period, now);
    expect(csv.endsWith("\r\n")).toBe(true);
    const lines = csv.split("\r\n").filter(Boolean);
    expect(lines).toHaveLength(4); // Kopf, Spalten, 19 % und 7 %
    expect(lines[1]!.startsWith("Umsatz (ohne Soll/Haben-Kz);Soll/Haben-Kennzeichen;")).toBe(true);
    for (const line of lines.slice(1)) expect(fields(line)).toHaveLength(125);
    expect(fields(lines[1]!)[113]).toBe("Festschreibung");
    expect(fields(lines[1]!)[114]).toBe("Leistungsdatum");
  });

  it("je Steuersatz eine Buchung brutto: Debitor an Erlöskonto", () => {
    const s = settings();
    const data = sample();
    const bookings = datevBookings([invoice({ data })], s);
    expect(bookings.map((b) => b.revenueAccount)).toEqual(
      data.taxGroups.map((g) => (g.rate === 19 ? 8400 : 8300)),
    );
    expect(bookings.reduce((a, b) => a + b.amount, 0)).toBe(data.total.gross);
    expect(bookings.every((b) => b.debtor === 10000)).toBe(true);

    const row = fields(buildDatevCsv(bookings, s, period, now).split("\r\n")[2]!);
    const g = data.taxGroups[0]!;
    expect(row[0]).toBe((g.gross / 100).toFixed(2).replace(".", ","));
    expect(row.slice(1, 3)).toEqual(["S", "EUR"]);
    expect(row.slice(6, 11)).toEqual([
      "10000",
      g.rate === 19 ? "8400" : "8300",
      "",
      "0112",
      "RE-00042",
    ]);
    expect(row[13]).toBe("Müßig & Söhne Best. 1042");
    expect(row[114]).toBe("20122026");
  });

  it("Gutschrift (C8): Haben, Betrag positiv, Bezug auf die Rechnung im Text", () => {
    const s = settings();
    const data = {
      ...sample(),
      creditNote: {
        invoiceNumber: "RE-00042",
        invoiceDate: "2026-12-01",
        refund: "refunded" as const,
        reason: "Widerruf",
      },
    };
    const bookings = datevBookings([invoice({ displayNumber: "GS-00001", data })], s);
    expect(bookings.every((b) => b.credit === true && b.amount > 0)).toBe(true);
    const row = fields(buildDatevCsv(bookings, s, period, now).split("\r\n")[2]!);
    expect(row[1]).toBe("H");
    expect(row[10]).toBe("GS-00001");
    expect(row[13]).toBe("Müßig & Söhne GS zu RE-00042");
  });

  it("Kundennummer als Debitor, Gast und zu große Nummern über den Sammeldebitor", () => {
    const s = settings({ debtorMode: "customer" });
    const debtors = datevBookings(
      [invoice(), invoice({ customerNumber: null }), invoice({ customerNumber: 70000 })],
      s,
    ).map((b) => b.debtor);
    expect(new Set(debtors)).toEqual(new Set([10007, 10000]));
    expect(debtors.filter((d) => d === 10007)).toHaveLength(2);
  });

  it("Kleinunternehmer auf 8195 (SKR04: 4185), Rechnungen ohne Betrag fallen weg", () => {
    const base = sample();
    const lines = base.lines.map((l) => ({ ...l, taxRate: 0 }));
    const data = sample({ lines, smallBusiness: true, taxGroups: taxGroups(lines, 490) });
    expect(datevBookings([invoice({ data })], settings()).map((b) => b.revenueAccount)).toEqual([
      8195,
    ]);
    expect(
      datevBookings([invoice({ data })], settings(defaultAccountingSettings("SKR04")))[0]!
        .revenueAccount,
    ).toBe(4185);
    const free = sample({ taxGroups: [{ rate: 19, gross: 0, net: 0, tax: 0 }] });
    expect(datevBookings([invoice({ data: free })], settings())).toEqual([]);
  });

  it("fehlendes Erlöskonto ist ein Fehler mit dem Steuersatz", () => {
    const s = settings({ revenueAccounts: { "19": 8400 } });
    expect(() => datevBookings([invoice()], s)).toThrow(DatevError);
    expect(() => datevBookings([invoice()], s)).toThrow(/7 % Umsatzsteuer/);
  });

  it("Texte: Anführungszeichen verdoppelt, Umbrüche raus, gekürzt", () => {
    const base = sample();
    const data = sample({
      buyer: { ...base.buyer, company: null, name: 'Anna "Wolle"; Schmidt\nGmbH' + "x".repeat(80) },
    });
    const s = settings();
    const line = buildDatevCsv(datevBookings([invoice({ data })], s), s, period, now).split(
      "\r\n",
    )[2]!;
    const text = fields(line)[13]!;
    expect(text.startsWith('Anna "Wolle"; Schmidt GmbH')).toBe(true);
    expect(text).toHaveLength(60);
    expect(line).toContain('"Anna ""Wolle""; Schmidt GmbH');
  });

  it("Windows-1252: Umlaute, ß und € als ein Byte, Unbekanntes als ?", () => {
    expect([...encodeWindows1252("Müß € – „x“ 😀")]).toEqual([
      0x4d, 0xfc, 0xdf, 0x20, 0x80, 0x20, 0x96, 0x20, 0x84, 0x78, 0x93, 0x20, 0x3f,
    ]);
  });

  it("Zeitraum innerhalb eines Wirtschaftsjahres", () => {
    expect(fiscalYearBegin("2026-03-15", 1)).toBe("2026-01-01");
    expect(fiscalYearBegin("2026-03-15", 7)).toBe("2025-07-01");
    expect(periodProblem(period, 1)).toBeNull();
    expect(periodProblem({ from: "2026-12-01", to: "2027-01-31" }, 1)).toMatch(/Wirtschaftsjahr/);
    expect(periodProblem({ from: "2026-06-01", to: "2026-07-31" }, 7)).toMatch(/Wirtschaftsjahr/);
    expect(periodProblem({ from: "2026-12-31", to: "2026-12-01" }, 1)).toMatch(/Ende/);
    expect(datevFileName(period)).toBe("EXTF_Buchungsstapel_20261201_20261231.csv");
  });

  it("Einstellungen: Kontenlängen und Debitorenbereich", () => {
    expect(accountingProblems(settings())).toEqual([]);
    expect(accountingProblems(settings({ accountLength: 5 }))).toHaveLength(4);
    expect(
      accountingProblems(
        settings({
          accountLength: 5,
          collectiveDebtor: 100000,
          revenueAccounts: { "19": 84000, "7": 83000, "0": 81950 },
        }),
      ),
    ).toEqual([]);
    expect(
      accountingProblems(
        settings({
          accountLength: 5,
          debtorMode: "customer",
          collectiveDebtor: 100000,
          revenueAccounts: {},
        }),
      ),
    ).toHaveLength(1);
  });
});
