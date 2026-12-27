import { PDFDocument, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import { formatRate, SHIPPING_COUNTRIES, type DunningLetter } from "@wawisys/db";
import { formatPrice } from "@wawisys/db/catalog";
import { pdfSafe, wrap } from "./invoice-pdf";
import { embedPdfaFonts } from "./pdfa";

/*
 * Mahnung als PDF (Phase O, Sprint O2), A4: Stufe, offene Rechnung, Mahngebühren, neue Frist und
 * Bankverbindung. Entsteht aus der Zeile in `dunning_notices` jederzeit gleich wieder. Schrift wie
 * bei der Rechnung, aber kein PDF/A – die Mahnung ist kein Buchungsbeleg (die Gebühren sind nicht
 * umsatzsteuerbar und stehen nicht in der Rechnung).
 */

const A4 = { width: 595.28, height: 841.89 };
const MARGIN = 56;
// Farben als Graustufen – PDFs kennen keine CSS-Tokens
const INK = rgb(0.12, 0.14, 0.19);
const MUTED = rgb(0.42, 0.45, 0.5);
const LINE = rgb(0.85, 0.86, 0.88);
const WARN = rgb(0.75, 0.2, 0.15);

const day = (d: Date) =>
  d.toLocaleDateString("de-DE", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    timeZone: "Europe/Berlin",
  });
const isoDay = (iso: string) => iso.split("-").reverse().join(".");
const formatIban = (iban: string) =>
  iban
    .replace(/\s+/g, "")
    .replace(/(.{4})/g, "$1 ")
    .trim();

/** Brieftext je Stufe; `deadline` als TT.MM.JJJJ */
export function dunningParagraphs(letter: DunningLetter, levels: number): string[] {
  const { notice, order, invoice } = letter;
  const deadline = isoDay(notice.deadline);
  const ref = invoice
    ? `die Rechnung ${invoice.number} vom ${day(invoice.issuedAt)} zu deiner Bestellung ${order.number}`
    : `deine Bestellung ${order.number}`;
  const due = order.paymentDueAt ? ` (fällig am ${day(order.paymentDueAt)})` : "";
  const text: string[] = [];
  // Teilzahlung da (O3)? Dann fehlt nur noch ein Rest
  const missing = notice.paid > 0 ? "noch nicht der ganze Betrag" : "noch keine Zahlung";
  if (notice.level <= 1) {
    text.push(
      `für ${ref}${due} ist ${missing} bei uns eingegangen. Vielleicht ist sie nur untergegangen – bitte überweise den offenen Betrag bis zum ${deadline}.`,
    );
  } else if (notice.level < levels) {
    text.push(
      `trotz unserer Zahlungserinnerung ist für ${ref}${due} ${missing} eingegangen. Bitte überweise den offenen Betrag einschließlich der Mahngebühr bis zum ${deadline}.`,
    );
  } else {
    text.push(
      `für ${ref}${due} ist trotz unserer Erinnerungen ${missing} eingegangen. Dies ist unsere letzte Mahnung: Bitte überweise den offenen Betrag bis spätestens ${deadline}.`,
      "Geht bis dahin keine Zahlung ein, behalten wir uns weitere Schritte vor, etwa ein gerichtliches Mahnverfahren – ohne dich noch einmal zu erinnern.",
    );
  }
  text.push(
    "Hast du in den letzten Tagen schon bezahlt? Dann betrachte dieses Schreiben bitte als gegenstandslos.",
  );
  return text;
}

/** Posten der Mahnung: Rechnung, frühere Gebühren, Gebühr dieser Stufe */
export function dunningRows(letter: DunningLetter): { label: string; amount: number }[] {
  const { notice, order, invoice } = letter;
  return [
    {
      label: invoice
        ? `Rechnung ${invoice.number} vom ${day(invoice.issuedAt)}`
        : `Bestellung ${order.number}`,
      amount: order.total,
    },
    // Rücksendung (C8): Gutschriften mindern den offenen Betrag
    ...(order.credited > 0 ? [{ label: "abzüglich Gutschriften", amount: -order.credited }] : []),
    ...letter.earlier.map((e) => ({
      label: `Mahngebühr (${e.label} vom ${day(e.createdAt)})`,
      amount: e.fee,
    })),
    ...(notice.fee > 0 ? [{ label: `Mahngebühr (${notice.label})`, amount: notice.fee }] : []),
    // Verzugszinsen und Teilzahlungen (O3)
    ...(notice.interest > 0
      ? [
          {
            label: letter.interest
              ? `Verzugszinsen (${formatRate(letter.interest.rate)} im Jahr seit ${day(letter.interest.from)})`
              : "Verzugszinsen",
            amount: notice.interest,
          },
        ]
      : []),
    ...(notice.paid > 0 ? [{ label: "abzüglich Zahlungen", amount: -notice.paid }] : []),
  ];
}

type TextOpts = { size?: number; font?: PDFFont; color?: typeof INK; align?: "left" | "right" };

export async function renderDunningLetter(
  letter: DunningLetter,
  levels: number,
): Promise<Uint8Array> {
  const { notice, seller, order } = letter;
  const doc = await PDFDocument.create();
  doc.setTitle(`${notice.label} – Bestellung ${order.number}`);
  doc.setAuthor(pdfSafe(seller.name));
  doc.setCreator("wawisys");
  doc.setProducer("wawisys");
  doc.setCreationDate(notice.createdAt);
  const { regular, bold } = await embedPdfaFonts(doc);
  const page: PDFPage = doc.addPage([A4.width, A4.height]);
  const text = (value: string, x: number, y: number, opts: TextOpts = {}) => {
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
  const right = A4.width - MARGIN;

  if (order.test)
    text("TESTBESTELLUNG", right, A4.height - 40, { font: bold, color: WARN, align: "right" });
  text(seller.name, MARGIN, A4.height - 64, { size: 16, font: bold });
  const senderLine = [
    seller.name,
    seller.street,
    [seller.postalCode, seller.city].filter(Boolean).join(" "),
  ]
    .filter(Boolean)
    .join(" · ");
  text(senderLine, MARGIN, A4.height - 140, { size: 7, color: MUTED });
  const a = order.billingAddress;
  [
    a.company,
    a.name,
    a.street,
    a.street2,
    `${a.postalCode} ${a.city}`,
    a.country !== "DE"
      ? (SHIPPING_COUNTRIES[a.country as keyof typeof SHIPPING_COUNTRIES] ?? a.country)
      : null,
  ]
    .filter((l): l is string => Boolean(l))
    .forEach((l, i) => text(l, MARGIN, A4.height - 160 - i * 13, { size: 10 }));

  // Angaben rechts
  const facts: [string, string][] = [
    ["Datum", day(notice.createdAt)],
    ["Bestellung", String(order.number)],
    ...(letter.invoice ? ([["Rechnung", letter.invoice.number]] as [string, string][]) : []),
    ["Zahlbar bis", isoDay(notice.deadline)],
  ];
  facts.forEach(([k, v], i) => {
    const y = A4.height - 160 - i * 13;
    text(k, right - 150, y, { color: MUTED });
    text(v, right, y, { align: "right", font: k === "Zahlbar bis" ? bold : regular });
  });

  let y = A4.height - 270;
  text(notice.label, MARGIN, y, { size: 14, font: bold });
  y -= 28;
  const width = A4.width - 2 * MARGIN;
  const paragraph = (value: string) => {
    for (const l of wrap(value, regular, 10, width)) {
      text(l, MARGIN, y, { size: 10 });
      y -= 14;
    }
    y -= 6;
  };
  paragraph(`Hallo ${a.name},`);
  const [first, ...rest] = dunningParagraphs(letter, levels);
  paragraph(first!);

  // Posten
  y -= 4;
  rule(y + 10);
  for (const row of dunningRows(letter)) {
    text(row.label, MARGIN, y);
    text(formatPrice(row.amount), right, y, { align: "right" });
    y -= 14;
  }
  rule(y + 10);
  text("Offener Betrag", MARGIN, y - 2, { size: 10, font: bold });
  text(formatPrice(notice.amount), right, y - 2, { size: 10, font: bold, align: "right" });
  y -= 30;

  if (seller.iban) {
    const bank = [
      `Empfänger: ${seller.bankAccountHolder || seller.name}`,
      `IBAN: ${formatIban(seller.iban)}`,
      seller.bic ? `BIC: ${seller.bic}` : null,
      `Verwendungszweck: ${letter.invoice ? `Rechnung ${letter.invoice.number}` : `Bestellung ${order.number}`}`,
    ].filter((l): l is string => Boolean(l));
    text("Bankverbindung", MARGIN, y, { font: bold });
    y -= 14;
    for (const l of bank) {
      text(l, MARGIN, y);
      y -= 12;
    }
    y -= 12;
  }
  for (const p of rest) paragraph(p);
  paragraph("Viele Grüße");
  paragraph(seller.name);

  // Fußzeile
  rule(78);
  const cols = [
    [seller.name, seller.street, [seller.postalCode, seller.city].filter(Boolean).join(" ")],
    [
      seller.email ? `E-Mail: ${seller.email}` : null,
      seller.phone ? `Telefon: ${seller.phone}` : null,
    ],
    [
      seller.vatId ? `USt-IdNr.: ${seller.vatId}` : null,
      seller.taxNumber ? `Steuernummer: ${seller.taxNumber}` : null,
    ],
  ].map((c) => c.filter((l): l is string => Boolean(l)));
  const colWidth = (A4.width - 2 * MARGIN) / 3;
  cols.forEach((lines, i) =>
    lines.forEach((l, j) => text(l, MARGIN + i * colWidth, 66 - j * 10, { size: 7, color: MUTED })),
  );
  return doc.save();
}
