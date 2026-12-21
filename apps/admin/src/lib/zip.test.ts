import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { readZip } from "./theme-export";
import { buildZip } from "./zip";

describe("ZIP schreiben", () => {
  it("lässt sich wieder lesen, auch mit Umlauten im Namen", () => {
    const zip = buildZip([
      { name: "EXTF_Buchungsstapel.csv", data: new TextEncoder().encode("a;b\r\n") },
      { name: "Belege/Rechnung-RE-00001 Müßig.pdf", data: new Uint8Array([37, 80, 68, 70]) },
      { name: "leer.txt", data: new Uint8Array() },
    ]);
    const files = readZip(Buffer.from(zip), () => true);
    expect([...files.keys()]).toEqual([
      "EXTF_Buchungsstapel.csv",
      "Belege/Rechnung-RE-00001 Müßig.pdf",
      "leer.txt",
    ]);
    expect(files.get("EXTF_Buchungsstapel.csv")!.toString()).toBe("a;b\r\n");
    expect([...files.get("Belege/Rechnung-RE-00001 Müßig.pdf")!]).toEqual([37, 80, 68, 70]);
  });

  it("besteht die Prüfung von unzip (CRC und Verzeichnis)", () => {
    const dir = mkdtempSync(path.join(tmpdir(), "zip-"));
    const file = path.join(dir, "test.zip");
    writeFileSync(file, buildZip([{ name: "a.txt", data: new TextEncoder().encode("hallo") }]));
    let out = "";
    try {
      out = execFileSync("unzip", ["-t", file], { encoding: "utf8" });
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return; // kein unzip installiert
      throw error;
    }
    expect(out).toContain("No errors detected");
  });
});
