import { PDFDocument, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import {
  buildCiiXml,
  refundSentence,
  SHIPPING_COUNTRIES,
  type InvoiceData,
  type InvoiceParty,
} from "@wawisys/db";
import { formatPrice } from "@wawisys/db/catalog";
import { embedPdfaFonts, finishPdfa } from "./pdfa";

/*
 * Rechnung als PDF (A4, DIN 5008 vereinfacht) aus den eingefrorenen Rechnungsdaten. Gleiche Daten
 * ergeben dieselbe Rechnung – fehlt die Datei, kann sie neu erzeugt werden. Seit Phase H1 als
 * E-Rechnung: PDF/A-3b mit eingebetteter `factur-x.xml` (ZUGFeRD 2.3, Profil EN 16931) und
 * eingebetteter Schrift Liberation Sans (Laufweiten wie Helvetica). Text bleibt auf WinAnsi
 * beschränkt: Umlaute, ß und € gehen, alles andere wird ersetzt.
 */

const A4 = { width: 595.28, height: 841.89 };
const MARGIN = 56;
// Farben als Graustufen – PDFs kennen keine CSS-Tokens
const INK = rgb(0.12, 0.14, 0.19);
const MUTED = rgb(0.42, 0.45, 0.5);
const LINE = rgb(0.85, 0.86, 0.88);

const WIN_ANSI_EXTRA = new Set("€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ");

/** Zeichen außerhalb von WinAnsi ersetzen, sonst bricht pdf-lib ab */
export function pdfSafe(text: string): string {
  return [...text.normalize("NFC")]
    .map((c) => {
      const code = c.codePointAt(0)!;
      if (c === "\n" || c === "\t") return " ";
      return (code >= 0x20 && code <= 0x7e) ||
        (code >= 0xa0 && code <= 0xff) ||
        WIN_ANSI_EXTRA.has(c)
        ? c
        : "?";
    })
    .join("");
}

const germanDate = (iso: string) => {
  const [y, m, d] = iso.split("-");
  return `${d}.${m}.${y}`;
};

const countryName = (code: string) =>
  SHIPPING_COUNTRIES[code as keyof typeof SHIPPING_COUNTRIES] ?? code;

function partyLines(p: InvoiceParty): string[] {
  return [
    p.company,
    p.name,
    p.street,
    p.street2,
    `${p.postalCode} ${p.city}`,
    p.country !== "DE" ? countryName(p.country) : null,
  ].filter((l): l is string => Boolean(l));
}

/** Text in Zeilen umbrechen, die in `width` passen */
export function wrap(text: string, font: PDFFont, size: number, width: number): string[] {
  const words = pdfSafe(text).split(" ");
  const lines: string[] = [];
  let line = "";
  for (const word of words) {
    const next = line ? `${line} ${word}` : word;
    if (font.widthOfTextAtSize(next, size) <= width || !line) line = next;
    else {
      lines.push(line);
      line = word;
    }
  }
  if (line) lines.push(line);
  return lines;
}

export interface InvoiceForPdf {
  displayNumber: string;
  issuedAt: Date;
  test: boolean;
  data: InvoiceData;
}

export async function renderInvoicePdf(invoice: InvoiceForPdf): Promise<Uint8Array> {
  const { data } = invoice;
  // Gutschrift (C8): Rechnungskorrektur zu einer Rechnung – eigener Titel und Bezug
  const credit = data.creditNote ?? null;
  const docName = credit ? "Gutschrift" : "Rechnung";
  // updateMetadata: false – sonst überschreibt pdf-lib Producer und Datum (PDF/A: Info = XMP)
  const doc = await PDFDocument.create({ updateMetadata: false });
  const { regular, bold } = await embedPdfaFonts(doc);

  let page: PDFPage = doc.addPage([A4.width, A4.height]);
  const text = (
    value: string,
    x: number,
    y: number,
    opts: { size?: number; font?: PDFFont; color?: typeof INK; align?: "left" | "right" } = {},
  ) => {
    const size = opts.size ?? 9;
    const font = opts.font ?? regular;
    const safe = pdfSafe(value);
    const dx = opts.align === "right" ? font.widthOfTextAtSize(safe, size) : 0;
    page.drawText(safe, { x: x - dx, y, size, font, color: opts.color ?? INK });
  };
  const rule = (y: number) =>
    page.drawLine({
      start: { x: MARGIN, y },
      end: { x: A4.width - MARGIN, y },
      thickness: 0.5,
      color: LINE,
    });

  const footer = () => {
    const s = data.seller;
    const cols = [
      [s.name, s.street, `${s.postalCode} ${s.city}`],
      [
        s.email ? `E-Mail: ${s.email}` : null,
        s.phone ? `Telefon: ${s.phone}` : null,
        s.vatId ? `USt-IdNr.: ${s.vatId}` : null,
        s.taxNumber ? `Steuernummer: ${s.taxNumber}` : null,
      ],
      [
        s.iban ? `Kontoinhaber: ${s.bankAccountHolder || s.name}` : null,
        s.iban ? `IBAN: ${s.iban.replace(/(.{4})/g, "$1 ").trim()}` : null,
        s.bic ? `BIC: ${s.bic}` : null,
        ...(s.register ?? []),
      ],
    ].map((c) => c.filter((l): l is string => Boolean(l)));
    rule(78);
    const colWidth = (A4.width - 2 * MARGIN) / 3;
    cols.forEach((lines, i) =>
      lines.forEach((l, j) =>
        text(l, MARGIN + i * colWidth, 66 - j * 10, { size: 7, color: MUTED }),
      ),
    );
  };

  const testBanner = () => {
    if (!invoice.test) return;
    text(
      credit ? "TESTGUTSCHRIFT – kein gültiger Beleg" : "TESTRECHNUNG – keine gültige Rechnung",
      A4.width / 2 + 120,
      A4.height - 40,
      {
        size: 9,
        font: bold,
        color: rgb(0.75, 0.2, 0.15),
        align: "right",
      },
    );
  };

  // Kopf: Absender, Rücksendezeile, Empfänger, Rechnungsangaben
  testBanner();
  text(data.seller.name, MARGIN, A4.height - 64, { size: 16, font: bold });
  text(
    [data.seller.name, data.seller.street, `${data.seller.postalCode} ${data.seller.city}`].join(
      " · ",
    ),
    MARGIN,
    A4.height - 140,
    { size: 7, color: MUTED },
  );
  partyLines(data.buyer).forEach((l, i) => text(l, MARGIN, A4.height - 160 - i * 13, { size: 10 }));

  const infoX = A4.width - MARGIN - 170;
  const issued = germanDate(
    invoice.issuedAt.toLocaleDateString("sv-SE", { timeZone: "Europe/Berlin" }),
  );
  const info: [string, string][] = [
    ...(credit
      ? ([
          ["Gutschriftnummer", invoice.displayNumber],
          ["Datum", issued],
          ["Zu Rechnung", credit.invoiceNumber],
          ["Rechnungsdatum", germanDate(credit.invoiceDate)],
        ] as [string, string][])
      : ([
          ["Rechnungsnummer", invoice.displayNumber],
          ["Rechnungsdatum", issued],
        ] as [string, string][])),
    ...((data.service
      ? [
          ["Leistung vom", germanDate(data.service.periodStart)],
          ["bis", germanDate(data.service.periodEnd)],
          ["Abo-Nummer", data.service.reference],
        ]
      : [
          ["Lieferdatum", germanDate(data.deliveryDate)],
          ["Bestellnummer", String(data.orderNumber)],
          ["Bestelldatum", germanDate(data.orderDate)],
        ]) as [string, string][]),
  ];
  info.forEach(([label, value], i) => {
    const y = A4.height - 160 - i * 13;
    text(label, infoX, y, { color: MUTED });
    text(value, A4.width - MARGIN, y, { align: "right" });
  });

  let y = A4.height - 270;
  text(
    credit
      ? `${invoice.test ? "Testgutschrift" : "Gutschrift"} (Rechnungskorrektur)`
      : invoice.test
        ? "Testrechnung"
        : "Rechnung",
    MARGIN,
    y,
    { size: 16, font: bold },
  );
  y -= 18;
  if (credit) {
    text(
      `Zu Rechnung ${credit.invoiceNumber} vom ${germanDate(credit.invoiceDate)} – Grund: ${credit.reason}`,
      MARGIN,
      y,
      { color: MUTED },
    );
    y -= 14;
  }
  const shipToDiffers = partyLines(data.shipTo).join("|") !== partyLines(data.buyer).join("|");
  if (shipToDiffers) {
    text(`Lieferanschrift: ${partyLines(data.shipTo).join(", ")}`, MARGIN, y, { color: MUTED });
    y -= 14;
  }
  y -= 10;

  // Positionen
  const cols = {
    pos: MARGIN,
    item: MARGIN + 24,
    qty: A4.width - MARGIN - 190,
    unit: A4.width - MARGIN - 120,
    rate: A4.width - MARGIN - 70,
    total: A4.width - MARGIN,
  };
  const itemWidth = cols.qty - cols.item - 30;
  const header = () => {
    text("Pos.", cols.pos, y, { font: bold, size: 8 });
    text(data.service ? "Leistung" : "Artikel", cols.item, y, { font: bold, size: 8 });
    text("Menge", cols.qty, y, { font: bold, size: 8, align: "right" });
    text("Einzelpreis", cols.unit, y, { font: bold, size: 8, align: "right" });
    if (!data.smallBusiness) text("USt.", cols.rate, y, { font: bold, size: 8, align: "right" });
    text("Gesamt", cols.total, y, { font: bold, size: 8, align: "right" });
    y -= 6;
    rule(y);
    y -= 14;
  };
  const newPageIfNeeded = (needed: number) => {
    if (y - needed > 110) return;
    footer();
    page = doc.addPage([A4.width, A4.height]);
    testBanner();
    y = A4.height - 70;
    text(`${docName} ${invoice.displayNumber} – Fortsetzung`, MARGIN, y, { color: MUTED });
    y -= 24;
    header();
  };
  header();

  const rows = [
    ...data.lines.map((l) => ({
      title: [l.title, l.label ? `(${l.label})` : ""].filter(Boolean).join(" "),
      detail: l.sku ? `Art.-Nr. ${l.sku}` : "",
      quantity: String(l.quantity),
      unit: formatPrice(l.unitPrice),
      rate: `${l.taxRate} %`,
      total: formatPrice(l.lineTotal),
    })),
    // Rabattcode (P2): Nachlass auf die Waren, die Steuer unten ist schon darauf gerechnet
    ...(data.discount && data.discount.gross > 0
      ? [
          {
            title: data.discount.code ? `Rabatt (Code ${data.discount.code})` : "Rabatt",
            detail: "anteilig auf die Positionen",
            quantity: "1",
            unit: formatPrice(-data.discount.gross),
            rate: "anteilig",
            total: formatPrice(-data.discount.gross),
          },
        ]
      : []),
    // Leistungen (T3) haben keinen Versand
    ...(data.service
      ? []
      : data.shipping.gross > 0
        ? [
            {
              title: data.shipping.label,
              detail: "",
              quantity: "1",
              unit: formatPrice(data.shipping.gross),
              rate: "anteilig",
              total: formatPrice(data.shipping.gross),
            },
          ]
        : credit
          ? []
          : [
              {
                title: data.shipping.label,
                detail:
                  data.discount && data.discount.gross === 0 ? `Code ${data.discount.code}` : "",
                quantity: "1",
                unit: "kostenlos",
                rate: "",
                total: formatPrice(0),
              },
            ]),
  ];
  rows.forEach((row, i) => {
    const titleLines = wrap(row.title, regular, 9, itemWidth);
    newPageIfNeeded(14 * (titleLines.length + (row.detail ? 1 : 0)) + 6);
    text(String(i + 1), cols.pos, y);
    text(row.quantity, cols.qty, y, { align: "right" });
    text(row.unit, cols.unit, y, { align: "right" });
    if (!data.smallBusiness) text(row.rate, cols.rate, y, { align: "right" });
    text(row.total, cols.total, y, { align: "right" });
    titleLines.forEach((l, j) => text(l, cols.item, y - j * 12));
    y -= 12 * titleLines.length;
    if (row.detail) {
      text(row.detail, cols.item, y, { size: 7.5, color: MUTED });
      y -= 11;
    }
    y -= 6;
  });
  rule(y + 4);
  y -= 12;

  // Summen
  newPageIfNeeded(30 + 28 * data.taxGroups.length);
  const sumLabelX = A4.width - MARGIN - 200;
  const sum = (label: string, value: string, strong = false) => {
    text(label, sumLabelX, y, { font: strong ? bold : regular, size: strong ? 10 : 9 });
    text(value, A4.width - MARGIN, y, {
      font: strong ? bold : regular,
      size: strong ? 10 : 9,
      align: "right",
    });
    y -= strong ? 16 : 13;
  };
  if (data.smallBusiness) {
    sum("Gesamtbetrag", formatPrice(data.total.gross), true);
  } else {
    for (const g of data.taxGroups) sum(`Nettobetrag ${g.rate} %`, formatPrice(g.net));
    for (const g of data.taxGroups) {
      if (g.rate > 0) sum(`Umsatzsteuer ${g.rate} %`, formatPrice(g.tax));
    }
    sum("Gesamtbetrag (brutto)", formatPrice(data.total.gross), true);
  }
  y -= 10;

  // Hinweise
  const notes: string[] = [];
  if (data.smallBusiness) {
    notes.push("Gemäß § 19 UStG wird keine Umsatzsteuer berechnet.");
  }
  if (credit) {
    notes.push(
      data.service
        ? "Mit dieser Gutschrift korrigieren wir die oben genannte Rechnung um den erstatteten Betrag."
        : "Mit dieser Gutschrift korrigieren wir die oben genannte Rechnung um die zurückgesandten Positionen.",
      refundSentence(credit.refund, data.payment.provider, data.payment.paidAt),
    );
  } else if (data.payment.paidAt) {
    const via =
      data.payment.provider === "prepayment"
        ? "per Überweisung"
        : data.payment.provider === "paypal"
          ? "per PayPal"
          : data.payment.provider === "mollie" || data.payment.provider === "stripe"
            ? "online"
            : "";
    notes.push(
      `Der Betrag wurde am ${germanDate(data.payment.paidAt)} ${via} bezahlt.`.replace("  ", " "),
    );
  }
  if (!credit && !data.payment.paidAt && data.payment.dueDate) {
    // Kauf auf Rechnung (O2): Zahlungsziel und Bankverbindung
    const bank = data.seller.iban
      ? ` auf das Konto ${data.seller.bankAccountHolder || data.seller.name}, IBAN ${data.seller.iban.replace(/(.{4})/g, "$1 ").trim()}${data.seller.bic ? `, BIC ${data.seller.bic}` : ""}`
      : "";
    notes.push(
      `Bitte überweise den Betrag bis ${germanDate(data.payment.dueDate)} ohne Abzug${bank}. Verwendungszweck: Rechnung ${invoice.displayNumber}.`,
    );
  }
  if (!data.service) notes.push("Das Lieferdatum entspricht dem Versandtag.");
  newPageIfNeeded(14 * notes.length);
  for (const note of notes) {
    for (const l of wrap(note, regular, 9, A4.width - 2 * MARGIN)) {
      text(l, MARGIN, y);
      y -= 12;
    }
  }

  footer();
  await finishPdfa(
    doc,
    {
      title: `${docName} ${invoice.displayNumber}`,
      author: pdfSafe(data.seller.name),
      creator: "wawisys",
      producer: "wawisys",
      date: invoice.issuedAt,
      facturX: { fileName: "factur-x.xml", conformance: "EN 16931" },
    },
    { xml: buildCiiXml(invoice, "en16931") },
  );
  return doc.save({ useObjectStreams: false });
}
