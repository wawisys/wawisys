import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { FileTooLargeError, removeFile, storeFile } from "./files.js";
import { readStored } from "./read.js";

const root = await mkdtemp(path.join(tmpdir(), "wawisys-files-"));
afterAll(() => rm(root, { recursive: true, force: true }));

const stream = (text: string) => new Blob([text]).stream();

describe("Dateien zum Herunterladen", () => {
  it("speichert ohne Endung – /media liefert sie nicht aus", async () => {
    const stored = await storeFile(root, "tenants/t1/downloads", stream("Hallo"), 100);
    expect(stored.size).toBe(5);
    expect(path.extname(stored.path)).toBe("");
    expect(await readFile(path.join(root, stored.path), "utf8")).toBe("Hallo");
    expect(await readStored(root, stored.path)).toBeNull();
    await removeFile(root, stored.path);
    expect(await readdir(path.join(root, "tenants/t1/downloads"))).toEqual([]);
  });

  it("bricht über der Grenze ab und räumt auf", async () => {
    await expect(
      storeFile(root, "tenants/t2/downloads", stream("x".repeat(20)), 10),
    ).rejects.toThrow(FileTooLargeError);
    expect(await readdir(path.join(root, "tenants/t2/downloads"))).toEqual([]);
  });
});
