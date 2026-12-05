import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import { avvDocument, type AvvParty } from "@wawisys/legal";
import { pdfSafe, wrap } from "./invoice-pdf";

/*
 * AVV als PDF mit den Firmendaten des Händlers (Einstellungen → Rechtliches). Text aus
 * @wawisys/legal – derselbe wie auf wawisys.com/avv. Seitenumbruch automatisch.
 */

const A4 = { width: 595.28, height: 841.89 };
const MARGIN = 56;
const WIDTH = A4.width - 2 * MARGIN;
// Graustufen – PDFs kennen keine CSS-Tokens
const INK = rgb(0.12, 0.14, 0.19);
const MUTED = rgb(0.42, 0.45, 0.5);

export async function renderAvvPdf(
  controller: AvvParty,
  createdAt = new Date(),
): Promise<Uint8Array> {
  const doc = avvDocument(controller);
  const pdf = await PDFDocument.create();
  pdf.setTitle(pdfSafe(`${doc.title} – ${controller.name}`));
  pdf.setAuthor("wawisys");
  const regular = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);

  let page: PDFPage = pdf.addPage([A4.width, A4.height]);
  let y = A4.height - MARGIN;
  const ensure = (height: number) => {
    if (y - height < MARGIN) {
      page = pdf.addPage([A4.width, A4.height]);
      y = A4.height - MARGIN;
    }
  };
  const text = (
    value: string,
    options: {
      font?: PDFFont;
      size?: number;
      color?: typeof INK;
      indent?: number;
      gap?: number;
    } = {},
  ) => {
    const font = options.font ?? regular;
    const size = options.size ?? 10;
    const indent = options.indent ?? 0;
    const lineHeight = size * 1.4;
    for (const line of wrap(value, font, size, WIDTH - indent)) {
      ensure(lineHeight);
      page.drawText(line, {
        x: MARGIN + indent,
        y: y - size,
        size,
        font,
        color: options.color ?? INK,
      });
      y -= lineHeight;
    }
    y -= options.gap ?? 6;
  };

  text(doc.title, { font: bold, size: 16, gap: 4 });
  text(`Stand: ${doc.version} · erstellt am ${createdAt.toLocaleDateString("de-DE")}`, {
    color: MUTED,
    size: 9,
    gap: 14,
  });
  for (const party of doc.parties) text(party, { gap: 4 });
  y -= 8;
  for (const section of [...doc.sections, ...doc.annexes]) {
    ensure(40);
    text(section.title, { font: bold, size: 11, gap: 4 });
    for (const paragraph of section.paragraphs) text(paragraph);
    for (const item of section.items ?? []) {
      ensure(14);
      page.drawText("–", { x: MARGIN, y: y - 10, size: 10, font: regular, color: INK });
      text(item, { indent: 12, gap: 3 });
    }
    y -= 8;
  }
  text(
    "Dieser Vertrag ist Bestandteil der AGB von wawisys und wurde mit ihnen elektronisch geschlossen; eine Unterschrift ist nicht erforderlich.",
    { color: MUTED, size: 9 },
  );
  return pdf.save();
}
