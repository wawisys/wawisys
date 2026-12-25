import { rgb } from "pdf-lib";
import { purchaseNumber, SHIPPING_COUNTRIES, type PackingSender } from "@wawisys/db";
import { formatPrice } from "@wawisys/db/catalog";
import { pdfSafe } from "./invoice-pdf";
import { senderFooter, Writer } from "./packing-pdf";

/*
 * Bestellung beim Lieferanten als PDF (Einkauf ausbauen), A4. Kein Beleg im Sinne der
 * Buchhaltung – die Rechnung schreibt der Lieferant. Einkaufspreise nur, wenn die Bestellung sie
 * zeigen soll (`showPrices`); unbekannte Preise bleiben leer.
 */

const A4 = { width: 595.28, height: 841.89 };
const MARGIN = 56;
const MUTED = rgb(0.42, 0.45, 0.5);
const BOTTOM = 100;

export interface PurchaseAddress {
  name: string;
  street: string;
  postalCode: string;
  city: string;
  country: string;
}

export interface PurchaseForPdf {
  number: number;
  /** Bestelldatum: Tag der Bestellung, sonst heute */
  date: Date;
  expectedAt: string | null;
  note: string;
  showPrices: boolean;
  supplier: {
    name: string;
    contactName: string;
    customerNumber: string;
    street: string;
    postalCode: string;
    city: string;
    country: string;
  };
  /** Lieferanschrift: Ziel-Lager, sonst die Firma */
  deliverTo: PurchaseAddress;
  lines: {
    sku: string;
    supplierSku: string;
    title: string;
    quantity: number;
    price: number | null;
  }[];
}

const day = (d: Date) => d.toLocaleDateString("de-DE", { timeZone: "Europe/Berlin" });
const isoDay = (iso: string) => {
  const [y, m, d] = iso.split("-");
  return `${d}.${m}.${y}`;
};
const countryName = (code: string) =>
  SHIPPING_COUNTRIES[code as keyof typeof SHIPPING_COUNTRIES] ?? code;

function address(a: { street: string; postalCode: string; city: string; country: string }) {
  return [
    a.street,
    [a.postalCode, a.city].filter(Boolean).join(" "),
    a.country && a.country !== "DE" ? countryName(a.country) : null,
  ].filter((l): l is string => Boolean(l));
}

export function purchaseFileName(number: number): string {
  return `Bestellung-${purchaseNumber(number)}.pdf`;
}

export async function renderPurchaseOrder(
  sender: PackingSender,
  order: PurchaseForPdf,
): Promise<Uint8Array> {
  const title = `Bestellung ${purchaseNumber(order.number)}`;
  const w = await Writer.create(title);
  w.doc.setAuthor(pdfSafe(sender.name));
  w.addPage();

  w.text(sender.name, MARGIN, A4.height - 64, { size: 16, font: w.bold });
  w.text(
    [sender.name, sender.street, [sender.postalCode, sender.city].filter(Boolean).join(" ")]
      .filter(Boolean)
      .join(" · "),
    MARGIN,
    A4.height - 140,
    { size: 7, color: MUTED },
  );
  const s = order.supplier;
  [s.name, s.contactName ? `z. Hd. ${s.contactName}` : null, ...address(s)]
    .filter((l): l is string => Boolean(l))
    .forEach((l, i) => w.text(l, MARGIN, A4.height - 160 - i * 13, { size: 10 }));

  const infoX = A4.width - MARGIN - 190;
  const info: [string, string][] = [
    ["Bestellnummer", purchaseNumber(order.number)],
    ["Bestelldatum", day(order.date)],
  ];
  if (s.customerNumber) info.push(["Unsere Kundennummer", s.customerNumber]);
  if (order.expectedAt) info.push(["Liefertermin", isoDay(order.expectedAt)]);
  info.forEach(([label, value], i) => {
    const y = A4.height - 160 - i * 13;
    w.text(label, infoX, y, { color: MUTED });
    w.text(value, A4.width - MARGIN, y, { align: "right" });
  });

  w.y = A4.height - 270;
  w.text("Bestellung", MARGIN, w.y, { size: 16, font: w.bold });
  w.y -= 22;
  const fullWidth = A4.width - 2 * MARGIN;
  for (const l of w.wrap(
    `Bitte liefern an: ${[order.deliverTo.name, ...address(order.deliverTo)].join(", ")}`,
    fullWidth,
  )) {
    w.text(l, MARGIN, w.y);
    w.y -= 12;
  }
  w.y -= 14;

  const prices = order.showPrices;
  const cols = {
    pos: MARGIN,
    sku: MARGIN + 28,
    item: MARGIN + 130,
    qty: prices ? A4.width - MARGIN - 150 : A4.width - MARGIN,
    price: A4.width - MARGIN - 75,
    sum: A4.width - MARGIN,
  };
  const itemWidth = cols.qty - cols.item - 40;
  const skuWidth = cols.item - cols.sku - 8;
  const header = () => {
    w.text("Pos.", cols.pos, w.y, { font: w.bold, size: 8 });
    w.text("Ihre Art.-Nr.", cols.sku, w.y, { font: w.bold, size: 8 });
    w.text("Artikel", cols.item, w.y, { font: w.bold, size: 8 });
    w.text("Menge", cols.qty, w.y, { font: w.bold, size: 8, align: "right" });
    if (prices) {
      w.text("Preis netto", cols.price, w.y, { font: w.bold, size: 8, align: "right" });
      w.text("Summe netto", cols.sum, w.y, { font: w.bold, size: 8, align: "right" });
    }
    w.y -= 6;
    w.rule(w.y);
    w.y -= 14;
  };
  const newPageIfNeeded = (needed: number) => {
    if (w.y - needed > BOTTOM) return;
    senderFooter(w, sender);
    w.addPage();
    w.y = A4.height - 70;
    w.text(`${title} – Fortsetzung`, MARGIN, w.y, { color: MUTED });
    w.y -= 24;
    header();
  };
  const fit = (value: string, size: number) => {
    let v = pdfSafe(value);
    while (v.length > 1 && w.regular.widthOfTextAtSize(v, size) > skuWidth) v = v.slice(0, -1);
    return v.length < pdfSafe(value).length ? `${v.slice(0, -1)}…` : v;
  };
  header();

  let total = 0;
  let unknown = 0;
  order.lines.forEach((line, i) => {
    const titleLines = w.wrap(line.title, itemWidth);
    newPageIfNeeded(12 * titleLines.length + 16);
    w.text(String(i + 1), cols.pos, w.y);
    w.text(line.supplierSku ? fit(line.supplierSku, 9) : "–", cols.sku, w.y);
    w.text(String(line.quantity), cols.qty, w.y, { align: "right" });
    if (prices) {
      if (line.price !== null) {
        const sum = line.price * line.quantity;
        total += sum;
        w.text(formatPrice(line.price), cols.price, w.y, { align: "right" });
        w.text(formatPrice(sum), cols.sum, w.y, { align: "right" });
      } else unknown += 1;
    }
    titleLines.forEach((l, j) => w.text(l, cols.item, w.y - j * 12));
    w.y -= 12 * titleLines.length;
    w.text(`Unsere Art.-Nr. ${line.sku}`, cols.item, w.y, { size: 7.5, color: MUTED });
    w.y -= 16;
  });
  w.rule(w.y + 4);
  w.y -= 14;
  newPageIfNeeded(60);
  const pieces = order.lines.reduce((n, l) => n + l.quantity, 0);
  w.text(`${pieces} Stück`, cols.qty, w.y, {
    align: "right",
  });
  if (prices && total > 0) {
    w.text("Gesamt netto", cols.price, w.y, { font: w.bold, align: "right" });
    w.text(formatPrice(total), cols.sum, w.y, { font: w.bold, align: "right" });
  }
  w.y -= 14;
  if (prices && unknown > 0) {
    w.text(
      unknown === 1
        ? "Für eine Position ohne Preis gilt Ihre aktuelle Preisliste."
        : `Für ${unknown} Positionen ohne Preis gilt Ihre aktuelle Preisliste.`,
      MARGIN,
      w.y,
      { size: 8, color: MUTED },
    );
    w.y -= 12;
  }
  w.y -= 16;

  const closing = [
    ...(order.note ? order.note.split(/\r?\n/) : []),
    ...(order.note ? [""] : []),
    "Bitte bestätigen Sie uns die Bestellung und den Liefertermin.",
  ];
  for (const paragraph of closing) {
    if (!paragraph.trim()) {
      w.y -= 12;
      continue;
    }
    for (const l of w.wrap(paragraph, fullWidth)) {
      newPageIfNeeded(14);
      w.text(l, MARGIN, w.y);
      w.y -= 12;
    }
  }
  senderFooter(w, sender);
  return w.doc.save();
}
