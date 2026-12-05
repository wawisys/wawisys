import { PDFDocument } from "pdf-lib";
import { describe, expect, it } from "vitest";
import { carrierFromCode, EU_COUNTRIES, mergePdfs } from "./labels";

describe("Versandetiketten", () => {
  it("ordnet Sendclouds Kürzel unseren Versanddiensten zu", () => {
    expect(carrierFromCode("dhl_de")).toBe("dhl");
    expect(carrierFromCode("DPD")).toBe("dpd");
    expect(carrierFromCode("hermes_de")).toBe("hermes");
    expect(carrierFromCode("gls_de")).toBe("gls");
    expect(carrierFromCode("ups")).toBe("ups");
    expect(carrierFromCode("deutsche_post")).toBe("post");
    expect(carrierFromCode("sendcloud")).toBe("other");
  });

  it("Schweiz und Liechtenstein brauchen Zolldaten", () => {
    expect(EU_COUNTRIES.has("AT")).toBe(true);
    expect(EU_COUNTRIES.has("CH")).toBe(false);
    expect(EU_COUNTRIES.has("LI")).toBe(false);
  });

  it("fügt Etiketten-PDFs zu einem zusammen, Seitengröße bleibt", async () => {
    const pdf = async (pages: [number, number][]) => {
      const doc = await PDFDocument.create();
      for (const size of pages) doc.addPage(size);
      return Buffer.from(await doc.save());
    };
    // A4 (Sendcloud-Sammel-PDF mit zwei Seiten) und zwei DHL-Etiketten 100 × 200 mm
    const merged = await PDFDocument.load(
      await mergePdfs([
        await pdf([
          [595, 842],
          [595, 842],
        ]),
        await pdf([[283, 567]]),
        await pdf([[283, 567]]),
      ]),
    );
    expect(merged.getPageCount()).toBe(4);
    expect(merged.getPage(2).getSize()).toEqual({ width: 283, height: 567 });
  });
});
