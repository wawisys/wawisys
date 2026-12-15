import { crc32, deflateRawSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { ParseError, parseTable } from "./parse.js";
import { assertSafeZip, ZipGuardError } from "./zip-guard.js";

interface Entry {
  name: string;
  data: Buffer;
  /** Abweichende Größenangabe, wie sie ein Angreifer eintragen würde. */
  declared?: number;
  stored?: boolean;
}

/** Baut ein Zip-Archiv; `gap` schiebt Bytes zwischen zwei lokale Einträge (versteckter Eintrag). */
function makeZip(entries: Entry[], gap?: Buffer): Buffer {
  const locals: Buffer[] = [];
  const centrals: Buffer[] = [];
  let offset = 0;
  entries.forEach((e, i) => {
    const name = Buffer.from(e.name);
    const body = e.stored ? e.data : deflateRawSync(e.data);
    const size = e.declared ?? e.data.length;
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(e.stored ? 0 : 8, 8);
    local.writeUInt32LE(crc32(e.data), 14);
    local.writeUInt32LE(body.length, 18);
    local.writeUInt32LE(size, 22);
    local.writeUInt16LE(name.length, 26);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(e.stored ? 0 : 8, 10);
    central.writeUInt32LE(crc32(e.data), 16);
    central.writeUInt32LE(body.length, 20);
    central.writeUInt32LE(size, 24);
    central.writeUInt16LE(name.length, 28);
    central.writeUInt32LE(offset, 42);
    locals.push(local, name, body);
    centrals.push(central, name);
    offset += 30 + name.length + body.length;
    if (gap && i === 0) {
      locals.push(gap);
      offset += gap.length;
    }
  });
  const cd = Buffer.concat(centrals);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(cd.length, 12);
  eocd.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, cd, eocd]);
}

const xml = (s: string) =>
  Buffer.from(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>${s}`);

function minimalXlsx(): Entry[] {
  return [
    {
      name: "[Content_Types].xml",
      data: xml(
        `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>`,
      ),
    },
    {
      name: "_rels/.rels",
      data: xml(
        `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
      ),
    },
    {
      name: "xl/workbook.xml",
      data: xml(
        `<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Tabelle1" sheetId="1" r:id="rId1"/></sheets></workbook>`,
      ),
    },
    {
      name: "xl/_rels/workbook.xml.rels",
      data: xml(
        `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>`,
      ),
    },
    {
      name: "xl/worksheets/sheet1.xml",
      data: xml(
        `<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>SKU</t></is></c><c r="B1" t="inlineStr"><is><t>Name</t></is></c></row><row r="2"><c r="A2" t="inlineStr"><is><t>A-1</t></is></c><c r="B2" t="inlineStr"><is><t>Tasse</t></is></c></row></sheetData></worksheet>`,
      ),
    },
  ];
}

describe("assertSafeZip", () => {
  it("lässt eine normale XLSX durch und sie wird gelesen", async () => {
    const file = makeZip(minimalXlsx());
    expect(() => assertSafeZip(file)).not.toThrow();
    const table = await parseTable(file, "artikel.xlsx");
    expect(table).toEqual({ headers: ["SKU", "Name"], rows: [["A-1", "Tasse"]] });
  });

  it("stoppt eine Bombe, die beim Entpacken über die Grenze wächst", () => {
    const bomb = makeZip([{ name: "xl/a.xml", data: Buffer.alloc(5 * 1024 * 1024) }]);
    expect(bomb.length).toBeLessThan(20_000);
    expect(() => assertSafeZip(bomb, { maxBytes: 1024 * 1024 })).toThrow(ZipGuardError);
  });

  it("glaubt keiner gefälschten Größenangabe", () => {
    const lying = makeZip([{ name: "xl/a.xml", data: Buffer.alloc(200_000), declared: 10 }]);
    expect(() => assertSafeZip(lying, { maxBytes: 100_000 })).toThrow(ZipGuardError);
    expect(() => assertSafeZip(lying)).toThrow(ZipGuardError);
  });

  it("zählt die Summe aller Einträge", () => {
    const many = makeZip(
      Array.from({ length: 5 }, (_, i) => ({ name: `x${i}.xml`, data: Buffer.alloc(300_000) })),
    );
    expect(() => assertSafeZip(many, { maxBytes: 1_000_000 })).toThrow(ZipGuardError);
    expect(() => assertSafeZip(many, { maxBytes: 2_000_000 })).not.toThrow();
  });

  it("lehnt versteckte lokale Einträge zwischen den bekannten ab", () => {
    const hidden = makeZip(minimalXlsx(), Buffer.alloc(64, 1));
    expect(() => assertSafeZip(hidden)).toThrow(ZipGuardError);
  });

  it("lehnt zu viele Einträge und Müll ab", () => {
    const entries = Array.from({ length: 11 }, (_, i) => ({
      name: `e${i}`,
      data: Buffer.from("x"),
    }));
    expect(() => assertSafeZip(makeZip(entries), { maxEntries: 10 })).toThrow(ZipGuardError);
    expect(() => assertSafeZip(Buffer.from("kein zip"))).toThrow(ZipGuardError);
  });

  it("parseTable meldet die Bombe als deutschen Fehler", async () => {
    const bomb = makeZip([{ name: "xl/a.xml", data: Buffer.alloc(101 * 1024 * 1024) }]);
    await expect(parseTable(bomb, "bombe.xlsx")).rejects.toThrow(ParseError);
    await expect(parseTable(bomb, "bombe.xlsx")).rejects.toThrow(/beschädigt oder zu groß/);
  });
});
