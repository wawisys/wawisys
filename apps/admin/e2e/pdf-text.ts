import {
  decodePDFRawStream,
  PDFArray,
  PDFDict,
  PDFDocument,
  PDFName,
  PDFRawStream,
  PDFRef,
} from "pdf-lib";

/*
 * Text einer mit pdf-lib erzeugten PDF, je Text-Operator (Tj) eine Zeile. Eingebettete Schriften
 * (seit Phase H1, PDF/A) schreiben Glyphen-Nummern – die ToUnicode-Tabelle je Schrift macht
 * daraus wieder Zeichen. Standardschriften (WinAnsi) gehen wie bisher. Reicht für Beträge und
 * Zeilen in Abnahmen und Tests, ist kein allgemeiner PDF-Leser.
 */

const bytes = (stream: PDFRawStream) => Buffer.from(decodePDFRawStream(stream).decode());

/** ToUnicode-CMap: bfchar und bfrange (beide Formen) */
function parseCMap(text: string): Map<number, string> {
  const map = new Map<number, string>();
  const utf16 = (hex: string) => Buffer.from(hex, "hex").swap16().toString("utf16le");
  for (const block of text.matchAll(/beginbfchar([\s\S]*?)endbfchar/g))
    for (const [, src, dst] of block[1]!.matchAll(/<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>/g))
      map.set(parseInt(src!, 16), utf16(dst!));
  for (const block of text.matchAll(/beginbfrange([\s\S]*?)endbfrange/g)) {
    for (const m of block[1]!.matchAll(
      /<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>\s*(?:<([0-9A-Fa-f]+)>|\[([^\]]*)\])/g,
    )) {
      const lo = parseInt(m[1]!, 16);
      const hi = parseInt(m[2]!, 16);
      if (m[3]) {
        const start = parseInt(m[3], 16);
        for (let c = lo; c <= hi; c++) map.set(c, String.fromCodePoint(start + c - lo));
      } else {
        const list = [...m[4]!.matchAll(/<([0-9A-Fa-f]+)>/g)].map((x) => utf16(x[1]!));
        list.forEach((s, i) => map.set(lo + i, s));
      }
    }
  }
  return map;
}

/** WinAnsi: 0x80 ist das Euro-Zeichen, 0x96 der Halbgeviertstrich */
const winAnsi = (s: string) => s.replaceAll("\x80", "€").replaceAll("\x96", "–");

export async function pdfText(pdf: Uint8Array): Promise<string> {
  const doc = await PDFDocument.load(pdf, { updateMetadata: false });
  const parts: string[] = [];
  for (const page of doc.getPages()) {
    const fonts = new Map<string, Map<number, string> | null>();
    const fontDict = page.node.Resources()?.lookupMaybe(PDFName.of("Font"), PDFDict);
    for (const [name, ref] of fontDict?.entries() ?? []) {
      const font = doc.context.lookup(ref, PDFDict);
      const toUnicode = font.lookup(PDFName.of("ToUnicode"));
      fonts.set(
        name.decodeText(),
        toUnicode instanceof PDFRawStream ? parseCMap(bytes(toUnicode).toString("latin1")) : null,
      );
    }
    const contents = page.node.Contents();
    const streams =
      contents instanceof PDFArray
        ? contents.asArray().map((r) => doc.context.lookup(r as PDFRef))
        : [contents];
    let cmap: Map<number, string> | null = null;
    for (const stream of streams) {
      if (!(stream instanceof PDFRawStream)) continue;
      const content = bytes(stream).toString("latin1");
      for (const m of content.matchAll(
        /\/([^\s/]+)\s+[\d.]+\s+Tf|<([0-9A-Fa-f]*)>\s*Tj|\(((?:[^()\\]|\\.)*)\)\s*Tj/g,
      )) {
        if (m[1] !== undefined) cmap = fonts.get(m[1]) ?? null;
        else if (m[2] !== undefined) {
          if (cmap) {
            let s = "";
            for (let i = 0; i + 4 <= m[2].length; i += 4)
              s += cmap.get(parseInt(m[2].slice(i, i + 4), 16)) ?? "?";
            parts.push(s);
          } else parts.push(winAnsi(Buffer.from(m[2], "hex").toString("latin1")));
        } else parts.push(winAnsi(m[3]!));
      }
    }
  }
  return parts.join("\n");
}
