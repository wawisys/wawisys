import { mkdir, mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import sharp from "sharp";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  copyImage,
  ImageError,
  removeImage,
  storedJpeg,
  storeImage,
  storeLogo,
} from "./process.js";
import { readStored } from "./read.js";
import { pickWidth, srcSet } from "./srcset.js";
import { resolveInside } from "./paths.js";

let root = "";
beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), "wawisys-media-"));
});
afterAll(async () => {
  await rm(root, { recursive: true, force: true });
});

const jpeg = (width: number, height: number, withExif = false) =>
  sharp({ create: { width, height, channels: 3, background: "#3a7" } })
    .jpeg()
    .withMetadata(withExif ? { orientation: 6, exif: { IFD0: { Copyright: "geheim" } } } : {})
    .toBuffer();

describe("storeImage", () => {
  it("erzeugt AVIF und WebP in allen kleineren Breiten, ohne hochzuskalieren", async () => {
    const image = await storeImage(root, "tenants/t1/products/p1", await jpeg(1000, 500));
    expect(image.widths).toEqual([320, 640, 960, 1000]);
    expect(image.width).toBe(1000);
    const files = await readdir(path.join(root, "tenants/t1/products/p1"));
    expect(files).toHaveLength(8);
    const stored = await readStored(root, `${image.basePath}-640.avif`);
    expect(stored?.mime).toBe("image/avif");
  });

  it("dreht nach EXIF und entfernt Metadaten", async () => {
    const image = await storeImage(root, "tenants/t1/products/p2", await jpeg(800, 400, true));
    // Orientierung 6: hochkant
    expect([image.width, image.height]).toEqual([400, 800]);
    const out = await sharp(path.join(root, `${image.basePath}-320.webp`)).metadata();
    expect(out.exif).toBeUndefined();
    expect(out.orientation ?? 1).toBe(1);
  });

  // 3000 × 2000 in zehn Dateien (fünf Breiten, AVIF und WebP) – auf geteilten CI-Rechnern
  // dauert das mehr als die üblichen 5 s (CI-Lauf vom 27.10.)
  it("große Bilder: höchstens 1920 px", { timeout: 30_000 }, async () => {
    const image = await storeImage(root, "tenants/t1/products/p3", await jpeg(3000, 2000));
    expect(image.widths).toEqual([320, 640, 960, 1280, 1920]);
  });

  it("lehnt Nicht-Bilder und SVG ab", async () => {
    await expect(storeImage(root, "x", Buffer.from("kein bild"))).rejects.toBeInstanceOf(
      ImageError,
    );
    const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"/>');
    await expect(storeImage(root, "x", svg)).rejects.toBeInstanceOf(ImageError);
  });

  it("removeImage löscht alle Dateien", async () => {
    const image = await storeImage(root, "tenants/t1/products/p4", await jpeg(700, 700));
    await removeImage(root, image);
    expect(await readdir(path.join(root, "tenants/t1/products/p4"))).toEqual([]);
  });

  it("copyImage legt eine unabhängige Kopie an", async () => {
    const image = await storeImage(root, "tenants/t1/products/p5", await jpeg(700, 400));
    const copy = await copyImage(root, image, "tenants/t1/theme");
    expect(copy.basePath).toMatch(/^tenants\/t1\/theme\/[0-9a-f]{16}$/);
    expect(copy.widths).toEqual(image.widths);
    await removeImage(root, image);
    expect(await readdir(path.join(root, "tenants/t1/theme"))).toHaveLength(copy.widths.length * 2);
  });

  it("copyImage bleibt im Speicher", async () => {
    const outside = { basePath: "../draussen", widths: [320], width: 320, height: 320 };
    await expect(copyImage(root, outside, "tenants/t1/theme")).rejects.toBeInstanceOf(ImageError);
  });
});

describe("storedJpeg", () => {
  it("macht aus dem WebP ein JPG, legt es ab, removeImage räumt es mit ab", async () => {
    const image = await storeImage(root, "tenants/t1/products/jpg", await jpeg(700, 400));
    const relative = `${image.basePath}-640.jpg`;
    const out = await storedJpeg(root, relative);
    expect(out).not.toBeNull();
    const meta = await sharp(out!).metadata();
    expect([meta.format, meta.width, meta.space]).toEqual(["jpeg", 640, "srgb"]);
    expect((await readStored(root, relative))?.mime).toBe("image/jpeg");
    await removeImage(root, image);
    expect(await readdir(path.join(root, "tenants/t1/products/jpg"))).toEqual([]);
  });

  it("nur Produktbilder in einer Breite, nur im Speicher", async () => {
    expect(await storedJpeg(root, "tenants/t1/products/fehlt-640.jpg")).toBeNull();
    expect(await storedJpeg(root, "tenants/t1/logo.jpg")).toBeNull();
    expect(await storedJpeg(root, "../aussen-640.jpg")).toBeNull();
  });
});

describe("storeLogo", () => {
  it("speichert PNG, höchstens 1200 px", async () => {
    const relative = await storeLogo(root, "tenants/t1", await jpeg(2000, 500));
    const meta = await sharp(path.join(root, relative)).metadata();
    expect([meta.format, meta.width]).toEqual(["png", 1200]);
  });
});

describe("Pfade und Lesen", () => {
  it("verhindert Ausbrüche aus dem Speicher", async () => {
    expect(resolveInside(root, "../etc/passwd")).toBeNull();
    expect(resolveInside(root, "/etc/passwd")).toBeNull();
    await writeFile(path.join(root, "x.svg"), "<svg/>");
    expect(await readStored(root, "x.svg")).toBeNull();
    expect(await readStored(root, "fehlt.webp")).toBeNull();
  });

  it("liefert Rechnungen (PDF) nie über /media aus", async () => {
    await mkdir(path.join(root, "invoices", "t"), { recursive: true });
    await writeFile(path.join(root, "invoices", "t", "RE-00001.pdf"), "%PDF-1.7");
    expect(await readStored(root, "invoices/t/RE-00001.pdf")).toBeNull();
  });
});

describe("srcset", () => {
  const image = { basePath: "tenants/t/products/p/ab", widths: [320, 640, 960] };
  it("baut srcset und wählt Breiten", () => {
    expect(srcSet(image, "webp")).toBe(
      "/media/tenants/t/products/p/ab-320.webp 320w, /media/tenants/t/products/p/ab-640.webp 640w, /media/tenants/t/products/p/ab-960.webp 960w",
    );
    expect(pickWidth(image, 500)).toBe(640);
    expect(pickWidth(image, 5000)).toBe(960);
  });
});
