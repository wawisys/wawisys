import { rgb } from "pdf-lib";
import type { PackingSender, StockValueReport } from "@wawisys/db";
import { formatPrice } from "@wawisys/db/catalog";
import { pdfSafe } from "./invoice-pdf";
import { senderFooter, Writer } from "./packing-pdf";

/*
 * Lagerwert zum Stichtag (Einkauf ausbauen) als CSV und PDF für den Steuerberater. Die Zahlen
 * kommen aus stockValueReport (Lagerjournal × EK netto, der am Stichtag galt).
 */

const today = () => new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Berlin" });

/** Stichtag aus der Adresse: gültiges Datum, nicht in der Zukunft; sonst heute (mit Meldung) */
export function stockValueDay(raw: string | undefined): { day: string; error: string | null } {
  const now = today();
  if (!raw) return { day: now, error: null };
  const valid =
    /^\d{4}-\d{2}-\d{2}$/.test(raw) &&
    new Date(`${raw}T12:00:00Z`).toISOString().slice(0, 10) === raw;
  if (!valid) return { day: now, error: "Bitte ein gültiges Datum wählen – gezeigt wird heute." };
  if (raw > now)
    return { day: now, error: "Der Stichtag liegt in der Zukunft – gezeigt wird heute." };
  return { day: raw, error: null };
}

const germanDay = (iso: string) => {
  const [y, m, d] = iso.split("-");
  return `${d}.${m}.${y}`;
};

/** Betrag in Cent als „1234,50“ – ohne Tausenderpunkt, damit Tabellen ihn als Zahl lesen */
const amount = (cents: number | null) =>
  cents === null ? "" : (cents / 100).toFixed(2).replace(".", ",");

const csvCell = (value: string) =>
  /[";\n\r]/.test(value) || /^[=+\-@]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;

export function stockValueCsv(report: StockValueReport): string {
  const head = [
    "Stichtag",
    "Lager",
    "Artikelnummer",
    "Artikel",
    "Bestand",
    "EK netto",
    "Wert netto",
    "EK geschätzt",
  ];
  const rows = report.rows.map((r) => [
    germanDay(report.day),
    r.warehouse,
    r.sku,
    r.title,
    String(r.quantity),
    amount(r.unitCost),
    amount(r.value),
    r.estimated ? "ja" : "",
  ]);
  rows.push([
    germanDay(report.day),
    "",
    "",
    "Summe",
    String(report.quantity),
    "",
    amount(report.total),
    "",
  ]);
  // BOM, damit Excel die Umlaute richtig liest
  return `\uFEFF${[head, ...rows].map((r) => r.map(csvCell).join(";")).join("\r\n")}\r\n`;
}

export const stockValueFileName = (day: string, ext: "csv" | "pdf") => `Lagerwert-${day}.${ext}`;

const A4 = { width: 595.28, height: 841.89 };
const MARGIN = 56;
const MUTED = rgb(0.42, 0.45, 0.5);
const BOTTOM = 100;

export async function stockValuePdf(
  sender: PackingSender,
  report: StockValueReport,
): Promise<Uint8Array> {
  const title = `Lagerwert zum ${germanDay(report.day)}`;
  const w = await Writer.create(title);
  w.doc.setAuthor(pdfSafe(sender.name));
  w.addPage();
  w.text(sender.name, MARGIN, w.y, { size: 10, color: MUTED });
  w.y -= 24;
  w.text(title, MARGIN, w.y, { size: 16, font: w.bold });
  w.y -= 18;
  for (const l of w.wrap(
    "Bestand am Ende des Stichtags je Artikel und Lager laut Lagerjournal, bewertet mit dem Einkaufspreis netto, der an diesem Tag galt. * = geschätzt (Tag vor Beginn der Preishistorie: letzter Wareneingang davor, sonst frühester bekannter Preis).",
    A4.width - 2 * MARGIN,
    8,
  )) {
    w.text(l, MARGIN, w.y, { size: 8, color: MUTED });
    w.y -= 11;
  }
  w.y -= 14;

  const cols = {
    sku: MARGIN,
    item: MARGIN + 90,
    warehouse: A4.width - MARGIN - 210,
    qty: A4.width - MARGIN - 120,
    cost: A4.width - MARGIN - 60,
    value: A4.width - MARGIN,
  };
  const itemWidth = cols.warehouse - cols.item - 8;
  const header = () => {
    w.text("Art.-Nr.", cols.sku, w.y, { font: w.bold, size: 8 });
    w.text("Artikel", cols.item, w.y, { font: w.bold, size: 8 });
    w.text("Lager", cols.warehouse, w.y, { font: w.bold, size: 8 });
    w.text("Bestand", cols.qty, w.y, { font: w.bold, size: 8, align: "right" });
    w.text("EK netto", cols.cost, w.y, { font: w.bold, size: 8, align: "right" });
    w.text("Wert", cols.value, w.y, { font: w.bold, size: 8, align: "right" });
    w.y -= 6;
    w.rule(w.y);
    w.y -= 13;
  };
  header();
  const cut = (value: string, width: number, size = 8) => {
    let v = pdfSafe(value);
    while (v.length > 1 && w.regular.widthOfTextAtSize(v, size) > width) v = v.slice(0, -1);
    return v.length < pdfSafe(value).length ? `${v.slice(0, -1)}…` : v;
  };
  for (const r of report.rows) {
    const lines = w.wrap(r.title, itemWidth, 8);
    if (w.y - 11 * lines.length < BOTTOM) {
      senderFooter(w, sender);
      w.addPage();
      w.text(`${title} – Fortsetzung`, MARGIN, w.y, { color: MUTED });
      w.y -= 24;
      header();
    }
    w.text(cut(r.sku, cols.item - cols.sku - 6), cols.sku, w.y, { size: 8 });
    lines.forEach((l, i) => w.text(l, cols.item, w.y - i * 11, { size: 8 }));
    w.text(cut(r.warehouse, cols.qty - cols.warehouse - 40), cols.warehouse, w.y, { size: 8 });
    w.text(String(r.quantity), cols.qty, w.y, { size: 8, align: "right" });
    const cost =
      r.unitCost === null ? "fehlt" : `${r.estimated ? "* " : ""}${formatPrice(r.unitCost)}`;
    w.text(cost, cols.cost, w.y, {
      size: 8,
      align: "right",
    });
    w.text(r.value === null ? "–" : formatPrice(r.value), cols.value, w.y, {
      size: 8,
      align: "right",
    });
    w.y -= 11 * lines.length + 3;
  }
  w.rule(w.y + 6);
  w.y -= 10;
  w.text("Summe", cols.item, w.y, { font: w.bold });
  w.text(String(report.quantity), cols.qty, w.y, { font: w.bold, align: "right" });
  w.text(formatPrice(report.total), cols.value, w.y, { font: w.bold, align: "right" });
  if (report.missing > 0) {
    w.y -= 16;
    w.text(
      report.missing === 1
        ? "1 Position ohne Einkaufspreis ist nicht im Wert enthalten."
        : `${report.missing} Positionen ohne Einkaufspreis sind nicht im Wert enthalten.`,
      MARGIN,
      w.y,
      { size: 8, color: MUTED },
    );
  }
  if (report.estimated > 0) {
    w.y -= 12;
    w.text(
      report.estimated === 1
        ? "1 Position mit geschätztem Einkaufspreis (*)."
        : `${report.estimated} Positionen mit geschätztem Einkaufspreis (*).`,
      MARGIN,
      w.y,
      { size: 8, color: MUTED },
    );
  }
  senderFooter(w, sender);
  return w.doc.save();
}
