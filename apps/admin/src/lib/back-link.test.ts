import { readdirSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { describe, expect, it } from "vitest";
import { backTarget, ROUTES } from "./back-link";

const APP = join(__dirname, "..", "app", "(app)");

function pages(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) return pages(full);
    if (entry.name !== "page.tsx") return [];
    const route = relative(APP, dir).split(sep).filter(Boolean).join("/");
    return [`/${route}`];
  });
}

describe("backTarget", () => {
  it("kennt alle Seiten des Admins", () => {
    expect([...ROUTES].sort()).toEqual(pages(APP).sort());
  });

  it("jedes Ziel ist eine echte Seite", () => {
    const concrete = (route: string) => route.replace(/\[[^\]]+\]/g, "x");
    for (const route of ROUTES) {
      const target = backTarget(concrete(route));
      if (!target) continue;
      const known = ROUTES.some(
        (r) => concrete(r) === target.href || (r === "/mehr" && target.href === "/mehr"),
      );
      expect(known, `${route} → ${target.href}`).toBe(true);
    }
  });

  it("erste Ebene ohne Knopf, darunter eine Ebene hoch", () => {
    expect(backTarget("/artikel")).toBeNull();
    expect(backTarget("/kunden/rabattcodes")).toBeNull();
    expect(backTarget("/artikel/123")).toEqual({ href: "/artikel", mobileOnly: false });
    expect(backTarget("/artikel/import/9")).toEqual({ href: "/artikel/import", mobileOnly: false });
    expect(backTarget("/kunden/newsletter/versand/5")).toEqual({
      href: "/kunden/newsletter/versand",
      mobileOnly: false,
    });
  });

  it("Einstellungen führen zur Übersicht", () => {
    expect(backTarget("/einstellungen/zahlung")).toEqual({ href: "/mehr", mobileOnly: false });
    expect(backTarget("/einstellungen/shop/seiten")).toEqual({
      href: "/einstellungen/shop",
      mobileOnly: false,
    });
    expect(backTarget("/apps")).toEqual({ href: "/mehr", mobileOnly: false });
    expect(backTarget("/inhalte")).toEqual({ href: "/mehr", mobileOnly: true });
    expect(backTarget("/bewertungen/mails")).toEqual({
      href: "/einstellungen/bewertungen",
      mobileOnly: false,
    });
  });
});
