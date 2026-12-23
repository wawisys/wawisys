import { describe, expect, it } from "vitest";
import { PERMISSIONS } from "@wawisys/db/roles";
import { APPS, appSchema, CATEGORIES, findApp } from "./catalog";
import { countByCategory, EMPTY_FILTER, filterApps, isPlain, statusOf } from "./filter";

describe("Katalog", () => {
  it("ist gültig nach dem Schema, IDs und Slugs eindeutig", () => {
    for (const app of APPS) expect(appSchema.safeParse(app).success).toBe(true);
    expect(new Set(APPS.map((a) => a.id)).size).toBe(APPS.length);
    expect(new Set(APPS.map((a) => a.slug)).size).toBe(APPS.length);
  });

  it("nutzt nur Berechtigungen aus PERMISSIONS", () => {
    for (const app of APPS) {
      for (const p of app.berechtigungen) expect(Object.hasOwn(PERMISSIONS, p)).toBe(true);
    }
  });

  it("lehnt unbekannte Berechtigungen ab", () => {
    const app = { ...APPS[0]!, berechtigungen: ["invoices:read"] };
    expect(appSchema.safeParse(app).success).toBe(false);
  });

  it("installierbare Apps haben ein Ziel im Backend, eingebaute auch", () => {
    for (const app of APPS.filter((a) => a.status !== "soon")) expect(app.ziel).toMatch(/^\//);
  });

  it("Mollie, Stripe und PayPal sind als Zahlung eingebaut (Einstellungen → Zahlung)", () => {
    for (const id of ["mollie", "stripe", "paypal"]) {
      expect(findApp(id)?.status).toBe("builtin");
      expect(findApp(id)?.ziel).toBe("/einstellungen/zahlung");
    }
  });

  it("jede Kategorie hat einen Namen", () => {
    for (const app of APPS) expect(CATEGORIES[app.kategorie]).toBeTruthy();
  });
});

describe("Filter", () => {
  it("ohne Filter alle Apps und „Empfohlen“ sichtbar", () => {
    expect(filterApps(APPS, EMPTY_FILTER)).toHaveLength(APPS.length);
    expect(isPlain(EMPTY_FILTER)).toBe(true);
    expect(isPlain({ ...EMPTY_FILTER, query: " dhl " })).toBe(false);
  });

  it("Suche in Name und Kurztext, ohne Groß/klein", () => {
    expect(filterApps(APPS, { ...EMPTY_FILTER, query: "DHL" }).map((a) => a.id)).toEqual(["dhl"]);
    expect(filterApps(APPS, { ...EMPTY_FILTER, query: "weiterleit" }).length).toBeGreaterThan(1);
  });

  it("Kategorie, Wirkt in, Kostenlos", () => {
    const imports = filterApps(APPS, { ...EMPTY_FILTER, category: "import" });
    expect(imports.every((a) => a.kategorie === "import")).toBe(true);
    const shop = filterApps(APPS, { ...EMPTY_FILTER, wirktIn: ["shop"] });
    expect(shop.every((a) => a.wirktIn.includes("shop"))).toBe(true);
    const free = filterApps(APPS, { ...EMPTY_FILTER, kostenlos: true });
    expect(free.every((a) => a.preis === "kostenlos")).toBe(true);
    expect(free.map((a) => a.id)).not.toContain("marktplaetze");
  });

  it("Status „Verfügbar“ schließt Eingebaute ein, „Installiert“ nutzt die Firma", () => {
    const live = filterApps(APPS, { ...EMPTY_FILTER, status: ["live"] }).map((a) => a.id);
    expect(live).toContain("mollie");
    expect(live).not.toContain("marktplaetze");
    const installed = new Set(["shopify"]);
    expect(statusOf(findApp("shopify")!, installed)).toBe("installed");
    expect(
      filterApps(APPS, { ...EMPTY_FILTER, status: ["installed"] }, installed).map((a) => a.id),
    ).toEqual(["shopify"]);
  });

  it("zählt je Kategorie", () => {
    const counts = countByCategory(APPS);
    expect(counts.all).toBe(APPS.length);
    expect(counts.import).toBe(6);
  });
});
