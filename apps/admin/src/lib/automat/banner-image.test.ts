/* eslint-disable no-restricted-syntax -- Testfarben eines Shops (Theme-Daten), keine Komponente */
import { readFile, writeFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";
import { BANNER_FORMATS, BANNER_TEMPLATES, type BannerFormat } from "@wawisys/db/automat";
import { renderBannerPng, renderBasePath } from "./banner-image";

/* Angebotsbild (KI Automat Sprint 4): drei Formate, zwei Vorlagen, langer Titel */

const content = {
  productTitle: "Butterkekse mit Vollmilchschokolade und Haselnuss, große Vorratspackung",
  bannerTitle: "{artikel} jetzt günstiger",
  percent: 30,
  offerPrice: 244,
  listPrice: 349,
  bestBefore: "2027-02-10",
};
const colors = { brand: "#7a4b2a", surface: "#f3efe7", shopName: "Demo GmbH" };

/** Breite und Höhe aus dem PNG-Kopf (IHDR) */
const size = (png: Buffer) => ({ width: png.readUInt32BE(16), height: png.readUInt32BE(20) });

describe("Angebotsbild", () => {
  for (const template of BANNER_TEMPLATES)
    for (const format of Object.keys(BANNER_FORMATS) as BannerFormat[])
      it(`${template} ${format}`, async () => {
        const png = await renderBannerPng(format, {
          content,
          colors,
          template,
          photo: process.env.BANNER_PHOTO ? await readFile(process.env.BANNER_PHOTO) : null,
        });
        expect(png.subarray(1, 4).toString()).toBe("PNG");
        expect(size(png)).toEqual({
          width: BANNER_FORMATS[format].width,
          height: BANNER_FORMATS[format].height,
        });
        if (process.env.BANNER_OUT)
          await writeFile(`${process.env.BANNER_OUT}/${template}-${format}.png`, png);
      }, 30_000);

  it("neuer Dateiname bei neuem Stand", () => {
    const a = renderBasePath("tenants/t", "c", "k1", "banner");
    expect(a).toMatch(/^tenants\/t\/campaigns\/c\/banner-[0-9a-f]{12}$/);
    expect(renderBasePath("tenants/t", "c", "k2", "banner")).not.toBe(a);
  });
});
