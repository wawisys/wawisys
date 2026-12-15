import { inflateRawSync } from "node:zlib";

/**
 * Schutz vor Zip-Bomben in XLSX-Dateien (eine XLSX ist ein Zip-Archiv).
 *
 * Die Excel-Bibliothek entpackt per Stream die lokalen Einträge der Reihe nach. Deshalb reicht es
 * nicht, die Größenangaben im Zentralverzeichnis zu glauben: Jeder Eintrag wird hier tatsächlich
 * entpackt, mit einer harten Obergrenze für die Summe (zlib `maxOutputLength`). Außerdem müssen die
 * lokalen Einträge lückenlos aufeinander folgen und genau dem Zentralverzeichnis entsprechen –
 * sonst könnte ein versteckter lokaler Eintrag an der Prüfung vorbei entpackt werden.
 */

export const MAX_UNPACKED_BYTES = 100 * 1024 * 1024;
export const MAX_ENTRIES = 2_000;

export class ZipGuardError extends Error {}

const EOCD = 0x06054b50;
const CENTRAL = 0x02014b50;
const LOCAL = 0x04034b50;
const DESCRIPTOR = 0x08074b50;

function fail(): never {
  throw new ZipGuardError("Die Excel-Datei ist beschädigt oder zu groß.");
}

function findEndOfCentralDirectory(buf: Buffer): number {
  // EOCD ist 22 Byte plus Kommentar (höchstens 65535 Byte) und steht am Ende.
  const stop = Math.max(0, buf.length - 22 - 0xffff);
  for (let i = buf.length - 22; i >= stop; i--) {
    if (buf.readUInt32LE(i) === EOCD) return i;
  }
  return fail();
}

export function assertSafeZip(
  buf: Buffer,
  limits: { maxBytes?: number; maxEntries?: number } = {},
): void {
  const maxBytes = limits.maxBytes ?? MAX_UNPACKED_BYTES;
  const maxEntries = limits.maxEntries ?? MAX_ENTRIES;
  if (buf.length < 22) fail();
  const eocd = findEndOfCentralDirectory(buf);
  const count = buf.readUInt16LE(eocd + 10);
  const cdSize = buf.readUInt32LE(eocd + 12);
  const cdOffset = buf.readUInt32LE(eocd + 16);
  // Zip64 (0xFFFF/0xFFFFFFFF) und mehrteilige Archive braucht keine echte Tabelle.
  if (count === 0xffff || cdOffset === 0xffffffff || cdSize === 0xffffffff) fail();
  if (buf.readUInt16LE(eocd + 4) !== 0 || buf.readUInt16LE(eocd + 8) !== count) fail();
  if (count === 0 || count > maxEntries) fail();
  if (cdOffset + cdSize !== eocd) fail();

  let remaining = maxBytes;
  let expectedLocal = 0; // Der erste lokale Eintrag beginnt am Dateianfang.
  let p = cdOffset;
  for (let n = 0; n < count; n++) {
    if (p + 46 > eocd || buf.readUInt32LE(p) !== CENTRAL) fail();
    const flags = buf.readUInt16LE(p + 8);
    const method = buf.readUInt16LE(p + 10);
    const compressed = buf.readUInt32LE(p + 20);
    const declared = buf.readUInt32LE(p + 24);
    const nameLen = buf.readUInt16LE(p + 28);
    const extraLen = buf.readUInt16LE(p + 30);
    const commentLen = buf.readUInt16LE(p + 32);
    const localOffset = buf.readUInt32LE(p + 42);
    const name = buf.subarray(p + 46, p + 46 + nameLen);
    p += 46 + nameLen + extraLen + commentLen;

    if (flags & 0x1) fail(); // verschlüsselt
    if (method !== 0 && method !== 8) fail();
    if (compressed === 0xffffffff || declared === 0xffffffff || localOffset === 0xffffffff) fail();
    if (declared > remaining) fail();
    if (localOffset !== expectedLocal) fail();

    const l = localOffset;
    if (l + 30 > cdOffset || buf.readUInt32LE(l) !== LOCAL) fail();
    const localNameLen = buf.readUInt16LE(l + 26);
    const localExtraLen = buf.readUInt16LE(l + 28);
    if (localNameLen !== nameLen || !buf.subarray(l + 30, l + 30 + nameLen).equals(name)) fail();
    const dataStart = l + 30 + localNameLen + localExtraLen;
    const dataEnd = dataStart + compressed;
    if (dataEnd > cdOffset) fail();

    const data = buf.subarray(dataStart, dataEnd);
    let size: number;
    if (method === 0) {
      size = data.length;
    } else {
      try {
        // Eine Bombe wirft hier, bevor sie den Speicher füllt.
        size = inflateRawSync(data, { maxOutputLength: Math.max(1, remaining) }).length;
      } catch {
        return fail();
      }
    }
    if (size !== declared || size > remaining) fail();
    remaining -= size;

    // Optionaler Datendeskriptor (Flag 3): 12 oder 16 Byte, mit oder ohne Signatur.
    let next = dataEnd;
    if (flags & 0x8) {
      next += next + 4 <= cdOffset && buf.readUInt32LE(next) === DESCRIPTOR ? 16 : 12;
    }
    if (next > cdOffset) fail();
    expectedLocal = next;
  }
  // Nach dem letzten Eintrag folgt direkt das Zentralverzeichnis: kein versteckter Rest.
  if (p !== eocd || expectedLocal !== cdOffset) fail();
}
