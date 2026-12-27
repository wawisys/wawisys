import { PDFDocument, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import {
  CARRIERS,
  formatBestBefore,
  pickList,
  SHIPPING_COUNTRIES,
  type PackingBatch,
  type PackingOrder,
  type PackingSender,
} from "@wawisys/db";
import { pdfSafe, wrap } from "./invoice-pdf";
import { embedPdfaFonts } from "./pdfa";

/*
 * Lieferschein und Packliste (Phase L) als PDF, A4. Keine Preise – der Lieferschein liegt dem
 * Paket bei, auch bei Geschenken. Mehrere Lieferscheine ergeben ein PDF mit je eigener Seite.
 * Schrift wie bei der Rechnung (Liberation Sans eingebettet), aber kein PDF/A: kein Beleg.
 */

const A4 = { width: 595.28, height: 841.89 };
const MARGIN = 56;
// Farben als Graustufen – PDFs kennen keine CSS-Tokens
const INK = rgb(0.12, 0.14, 0.19);
const MUTED = rgb(0.42, 0.45, 0.5);
const LINE = rgb(0.85, 0.86, 0.88);
const WARN = rgb(0.75, 0.2, 0.15);
const BOTTOM = 100;

const day = (d: Date) => d.toLocaleDateString("de-DE", { timeZone: "Europe/Berlin" });
const countryName = (code: string) =>
  SHIPPING_COUNTRIES[code as keyof typeof SHIPPING_COUNTRIES] ?? code;

type TextOpts = { size?: number; font?: PDFFont; color?: typeof INK; align?: "left" | "right" };

/** Seiten mit laufender Schreibposition (auch für das Bestell-PDF im Einkauf) */
export class Writer {
  page!: PDFPage;
  y = 0;
  constructor(
    readonly doc: PDFDocument,
    readonly regular: PDFFont,
    readonly bold: PDFFont,
  ) {}

  static async create(title: string) {
    const doc = await PDFDocument.create();
    doc.setTitle(title);
    doc.setCreator("wawisys");
    doc.setProducer("wawisys");
    const { regular, bold } = await embedPdfaFonts(doc);
    return new Writer(doc, regular, bold);
  }

  addPage() {
    this.page = this.doc.addPage([A4.width, A4.height]);
    this.y = A4.height - 64;
  }

  text(value: string, x: number, y: number, opts: TextOpts = {}) {
    const size = opts.size ?? 9;
    const font = opts.font ?? this.regular;
    const safe = pdfSafe(value);
    const dx = opts.align === "right" ? font.widthOfTextAtSize(safe, size) : 0;
    this.page.drawText(safe, { x: x - dx, y, size, font, color: opts.color ?? INK });
  }

  rule(y: number) {
    this.page.drawLine({
      start: { x: MARGIN, y },
      end: { x: A4.width - MARGIN, y },
      thickness: 0.5,
      color: LINE,
    });
  }

  /** Kästchen zum Abhaken */
  box(x: number, y: number) {
    this.page.drawRectangle({
      x,
      y: y - 1.5,
      width: 9,
      height: 9,
      borderColor: INK,
      borderWidth: 0.7,
    });
  }

  wrap(text: string, width: number, size = 9, font = this.regular) {
    return wrap(text, font, size, width);
  }
}

export function senderFooter(w: Writer, s: PackingSender) {
  const cols = [
    [s.name, s.street, [s.postalCode, s.city].filter(Boolean).join(" ")],
    [s.email ? `E-Mail: ${s.email}` : null, s.phone ? `Telefon: ${s.phone}` : null],
  ].map((c) => c.filter((l): l is string => Boolean(l)));
  w.rule(78);
  const colWidth = (A4.width - 2 * MARGIN) / 3;
  cols.forEach((lines, i) =>
    lines.forEach((l, j) =>
      w.text(l, MARGIN + i * colWidth, 66 - j * 10, { size: 7, color: MUTED }),
    ),
  );
}

function addressLines(a: PackingOrder["shippingAddress"]): string[] {
  return [
    a.company,
    a.name,
    a.street,
    a.street2,
    `${a.postalCode} ${a.city}`,
    a.country !== "DE" ? countryName(a.country) : null,
  ].filter((l): l is string => Boolean(l));
}

/** Überschrift: bei Teillieferungen mit der Nummer der Sendung */
export function deliveryNoteTitle(order: Pick<PackingOrder, "partial">): string {
  if (!order.partial) return "Lieferschein";
  return order.partial.shipment
    ? `Lieferschein – Teillieferung ${order.partial.shipment}`
    : "Lieferschein – Teillieferung";
}

/** Hinweis unter den Positionen: was noch folgt oder dass die Bestellung jetzt vollständig ist */
export function partialNote(order: Pick<PackingOrder, "partial">): string[] {
  if (!order.partial) return [];
  if (order.partial.remaining.length === 0)
    return ["Mit dieser Sendung ist deine Bestellung vollständig."];
  const rest = order.partial.remaining.map((r) => `${r.quantity} × ${r.title}`).join(", ");
  return [`Folgt noch in einer weiteren Sendung: ${rest}.`];
}

/** Ein Lieferschein ab einer neuen Seite */
function drawDeliveryNote(w: Writer, sender: PackingSender, order: PackingOrder, date: Date) {
  const banner = () => {
    if (order.test)
      w.text("TESTBESTELLUNG", A4.width - MARGIN, A4.height - 40, {
        size: 9,
        font: w.bold,
        color: WARN,
        align: "right",
      });
  };
  w.addPage();
  banner();
  w.text(sender.name, MARGIN, A4.height - 64, { size: 16, font: w.bold });
  w.text(
    [sender.name, sender.street, [sender.postalCode, sender.city].filter(Boolean).join(" ")]
      .filter(Boolean)
      .join(" · "),
    MARGIN,
    A4.height - 140,
    { size: 7, color: MUTED },
  );
  addressLines(order.shippingAddress).forEach((l, i) =>
    w.text(l, MARGIN, A4.height - 160 - i * 13, { size: 10 }),
  );

  const infoX = A4.width - MARGIN - 190;
  const info: [string, string][] = [
    ["Bestellnummer", String(order.number)],
    ["Bestelldatum", day(order.createdAt)],
    ["Lieferdatum", day(order.shippedAt ?? date)],
  ];
  if (order.carrier)
    info.push(["Versand", CARRIERS[order.carrier as keyof typeof CARRIERS] ?? order.carrier]);
  if (order.trackingNumber) info.push(["Sendungsnummer", order.trackingNumber]);
  info.forEach(([label, value], i) => {
    const y = A4.height - 160 - i * 13;
    w.text(label, infoX, y, { color: MUTED });
    w.text(value, A4.width - MARGIN, y, { align: "right" });
  });

  w.y = A4.height - 270;
  w.text(deliveryNoteTitle(order), MARGIN, w.y, { size: 16, font: w.bold });
  w.y -= 26;

  const fullWidth = A4.width - 2 * MARGIN;
  if (order.giftInfo) {
    w.text(`Ein Geschenk von ${order.giftInfo.from}`, MARGIN, w.y, { font: w.bold, size: 10 });
    w.y -= 14;
    if (order.giftInfo.message) {
      for (const paragraph of order.giftInfo.message.split(/\r?\n/)) {
        for (const l of w.wrap(paragraph || " ", fullWidth, 10)) {
          w.text(l, MARGIN, w.y, { size: 10 });
          w.y -= 13;
        }
      }
    }
    w.y -= 12;
  }

  const cols = { pos: MARGIN, sku: MARGIN + 28, item: MARGIN + 130, qty: A4.width - MARGIN };
  const itemWidth = cols.qty - cols.item - 50;
  const skuWidth = cols.item - cols.sku - 8;
  const header = () => {
    w.text("Pos.", cols.pos, w.y, { font: w.bold, size: 8 });
    w.text("Art.-Nr.", cols.sku, w.y, { font: w.bold, size: 8 });
    w.text("Artikel", cols.item, w.y, { font: w.bold, size: 8 });
    w.text("Menge", cols.qty, w.y, { font: w.bold, size: 8, align: "right" });
    w.y -= 6;
    w.rule(w.y);
    w.y -= 14;
  };
  const newPageIfNeeded = (needed: number) => {
    if (w.y - needed > BOTTOM) return;
    senderFooter(w, sender);
    w.addPage();
    banner();
    w.y = A4.height - 70;
    w.text(`Lieferschein zur Bestellung ${order.number} – Fortsetzung`, MARGIN, w.y, {
      color: MUTED,
    });
    w.y -= 24;
    header();
  };
  header();

  /** Art.-Nr. gekürzt, damit sie nicht in den Titel läuft */
  const sku = (value: string, size: number) => {
    let v = pdfSafe(value);
    while (v.length > 1 && w.regular.widthOfTextAtSize(v, size) > skuWidth) v = v.slice(0, -1);
    return v.length < pdfSafe(value).length ? `${v.slice(0, -1)}…` : v;
  };

  let pieces = 0;
  order.lines.forEach((line, i) => {
    // Bei Sets und Boxen ist das Label der Inhalt als Text – der steht darunter einzeln
    const title = line.label && !line.contents ? `${line.title} (${line.label})` : line.title;
    const titleLines = w.wrap(title, itemWidth);
    const parts = line.contents ?? [];
    newPageIfNeeded(12 * titleLines.length + 11 * Math.min(parts.length, 3) + 6);
    w.text(String(i + 1), cols.pos, w.y);
    w.text(sku(line.sku, 9), cols.sku, w.y);
    w.text(String(line.quantity), cols.qty, w.y, { align: "right" });
    titleLines.forEach((l, j) => w.text(l, cols.item, w.y - j * 12));
    w.y -= 12 * titleLines.length;
    const lineBatches = batchText(line.batches, true);
    if (lineBatches)
      for (const l of w.wrap(lineBatches, itemWidth, 7.5)) {
        newPageIfNeeded(10);
        w.text(l, cols.item, w.y, { size: 7.5, color: MUTED });
        w.y -= 10;
      }
    if (parts.length === 0) pieces += line.quantity;
    for (const p of parts) {
      newPageIfNeeded(11);
      pieces += p.quantity;
      w.text(sku(p.sku, 7.5), cols.sku, w.y, { size: 7.5, color: MUTED });
      const partBatches = batchText(p.batches, true);
      const lines = w.wrap(
        `${p.quantity} × ${p.title}${partBatches ? ` · ${partBatches}` : ""}`,
        itemWidth - 10,
        7.5,
      );
      lines.forEach((l, j) => w.text(l, cols.item + 10, w.y - j * 10, { size: 7.5, color: MUTED }));
      w.y -= 10 * lines.length + 1;
    }
    w.y -= 6;
  });
  w.rule(w.y + 4);
  w.y -= 14;
  newPageIfNeeded(40);
  w.text(`${pieces} ${pieces === 1 ? "Teil" : "Teile"}`, cols.qty, w.y, {
    font: w.bold,
    align: "right",
  });
  w.y -= 26;
  // Teillieferung (Versand ausbauen): was noch fehlt, damit niemand eine Lücke reklamiert
  for (const paragraph of partialNote(order)) {
    for (const l of w.wrap(paragraph, fullWidth)) {
      newPageIfNeeded(14);
      w.text(l, MARGIN, w.y);
      w.y -= 12;
    }
    w.y -= 6;
  }
  const contact = sender.email ? ` Bei Fragen erreichst du uns unter ${sender.email}.` : "";
  for (const l of w.wrap(`Bitte prüfe die Lieferung auf Vollständigkeit.${contact}`, fullWidth)) {
    w.text(l, MARGIN, w.y);
    w.y -= 12;
  }
  senderFooter(w, sender);
}

/** Lieferscheine – einer je Bestellung, jeder ab einer neuen Seite */
export async function renderDeliveryNotes(
  sender: PackingSender,
  orders: PackingOrder[],
  date = new Date(),
): Promise<Uint8Array> {
  const w = await Writer.create(
    orders.length === 1 ? `Lieferschein ${orders[0]!.number}` : "Lieferscheine",
  );
  w.doc.setAuthor(pdfSafe(sender.name));
  for (const order of orders) drawDeliveryNote(w, sender, order, date);
  return w.doc.save();
}

/**
 * Chargen (M2) als Text: „Charge L1, MHD 31.12.2027 (6)“ – Menge nur bei mehreren; beim
 * Verbrauchsdatum „verbr. bis“ statt „MHD“
 */
function batchText(batches: PackingBatch[] | undefined, withQuantity: boolean): string {
  if (!batches || batches.length === 0) return "";
  const one = (b: PackingBatch) =>
    `${b.number}${b.bestBefore ? `, ${b.useBy ? "verbr. bis" : "MHD"} ${formatBestBefore(b.bestBefore)}` : ""}${withQuantity && batches.length > 1 ? ` (${b.quantity})` : ""}`;
  return `Charge ${batches.map(one).join("; ")}`;
}

/** Packliste: was aus dem Lager kommt, summiert, mit Kästchen; danach die Bestellungen */
export async function renderPickList(
  sender: PackingSender,
  orders: PackingOrder[],
  date = new Date(),
): Promise<Uint8Array> {
  const w = await Writer.create("Packliste");
  w.doc.setAuthor(pdfSafe(sender.name));
  const rows = pickList(orders);
  const pieces = rows.reduce((n, r) => n + r.quantity, 0);
  const stamp = `${day(date)}, ${date.toLocaleTimeString("de-DE", {
    timeZone: "Europe/Berlin",
    hour: "2-digit",
    minute: "2-digit",
  })} Uhr`;

  // Lagerplätze (M1): eigene Spalte vorn, nur wenn ein Artikel einen hat
  const withBins = rows.some((r) => r.bin);
  const shift = withBins ? 70 : 0;
  const cols = {
    box: MARGIN,
    qty: MARGIN + 50,
    bin: MARGIN + 62,
    sku: MARGIN + 62 + shift,
    item: MARGIN + 160 + shift,
    orders: A4.width - MARGIN - 130,
  };
  const itemWidth = cols.orders - cols.item - 12;
  const ordersWidth = A4.width - MARGIN - cols.orders;
  const header = () => {
    w.text("Menge", cols.qty, w.y, { font: w.bold, size: 8, align: "right" });
    w.text("Art.-Nr.", cols.sku, w.y, { font: w.bold, size: 8 });
    if (withBins) w.text("Lagerplatz", cols.bin, w.y, { font: w.bold, size: 8 });
    w.text("Artikel", cols.item, w.y, { font: w.bold, size: 8 });
    w.text("Bestellungen", cols.orders, w.y, { font: w.bold, size: 8 });
    w.y -= 6;
    w.rule(w.y);
    w.y -= 14;
  };
  const pageFooter = () =>
    w.text(`${sender.name} · Packliste vom ${stamp}`, MARGIN, 60, { size: 7, color: MUTED });
  const continueOn = (head: () => void) => {
    pageFooter();
    w.addPage();
    w.y = A4.height - 70;
    w.text(`Packliste vom ${stamp} – Fortsetzung`, MARGIN, w.y, { color: MUTED });
    w.y -= 24;
    head();
  };

  w.addPage();
  w.text("Packliste", MARGIN, w.y, { size: 16, font: w.bold });
  w.y -= 18;
  w.text(
    `${stamp} · ${orders.length} ${orders.length === 1 ? "Bestellung" : "Bestellungen"} · ${pieces} ${pieces === 1 ? "Teil" : "Teile"}`,
    MARGIN,
    w.y,
    { color: MUTED },
  );
  w.y -= 28;
  header();
  for (const row of rows) {
    const titleLines = w.wrap(row.title, itemWidth);
    const batchLines = row.batches.length
      ? w.wrap(batchText(row.batches, true), itemWidth, 7.5)
      : [];
    const orderLines = w.wrap(
      row.orders.map((o) => (o.quantity > 1 ? `${o.number} (${o.quantity})` : o.number)).join(", "),
      ordersWidth,
      8,
    );
    const height =
      Math.max(12 * titleLines.length + 10 * batchLines.length, 12 * orderLines.length) + 8;
    if (w.y - height < BOTTOM) continueOn(header);
    w.box(cols.box, w.y);
    w.text(String(row.quantity), cols.qty, w.y, { font: w.bold, size: 10, align: "right" });
    if (withBins) w.text(row.bin ?? "–", cols.bin, w.y, { font: w.bold });
    w.text(row.sku || "–", cols.sku, w.y);
    titleLines.forEach((l, j) => w.text(l, cols.item, w.y - j * 12));
    batchLines.forEach((l, j) =>
      w.text(l, cols.item, w.y - 12 * titleLines.length - j * 10, { size: 7.5, color: MUTED }),
    );
    orderLines.forEach((l, j) => w.text(l, cols.orders, w.y - j * 12, { size: 8, color: MUTED }));
    w.y -= height;
  }
  w.rule(w.y + 4);

  // Bestellungen zum Abhaken beim Packen
  const orderHeader = () => {
    w.text("Bestellung", cols.qty, w.y, { font: w.bold, size: 8, align: "right" });
    w.text("Lieferadresse", cols.sku, w.y, { font: w.bold, size: 8 });
    w.text("Teile", A4.width - MARGIN, w.y, { font: w.bold, size: 8, align: "right" });
    w.y -= 6;
    w.rule(w.y);
    w.y -= 14;
  };
  w.y -= 24;
  if (w.y - 60 < BOTTOM) continueOn(() => undefined);
  w.text("Bestellungen", MARGIN, w.y, { size: 12, font: w.bold });
  w.y -= 20;
  orderHeader();
  for (const o of orders) {
    const a = o.shippingAddress;
    const count = o.lines.reduce(
      (n, l) => n + (l.contents ? l.contents.reduce((m, p) => m + p.quantity, 0) : l.quantity),
      0,
    );
    const notes = [o.test ? "Test" : null, o.giftInfo ? "Geschenk: keine Rechnung ins Paket" : null]
      .filter(Boolean)
      .join(" · ");
    const height = notes ? 30 : 20;
    if (w.y - height < BOTTOM) continueOn(orderHeader);
    w.box(cols.box, w.y);
    w.text(String(o.number), cols.qty, w.y, { font: w.bold, align: "right" });
    const where = [a.name, `${a.postalCode} ${a.city}`, a.country !== "DE" ? a.country : null]
      .filter(Boolean)
      .join(", ");
    w.text(w.wrap(where, A4.width - MARGIN - 40 - cols.sku)[0] ?? "", cols.sku, w.y);
    w.text(String(count), A4.width - MARGIN, w.y, { align: "right" });
    if (notes) w.text(notes, cols.sku, w.y - 11, { size: 7.5, color: WARN });
    w.y -= height;
  }
  pageFooter();
  return w.doc.save();
}
