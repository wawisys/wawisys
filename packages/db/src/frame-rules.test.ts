import { describe, expect, it } from "vitest";
import {
  checkFooter,
  checkTopbar,
  copyrightLine,
  DEFAULT_FRAME,
  resolveFooter,
  resolveTopbar,
} from "./frame-rules.js";

describe("Top-Leiste", () => {
  it("ohne Daten: aus", () => {
    expect(resolveTopbar(undefined)).toEqual(DEFAULT_FRAME.topbar);
  });
  it("verwirft Unpassendes: unbekanntes Icon, gefährlicher Link, leerer Text, falsche Farbe", () => {
    const t = resolveTopbar({
      enabled: true,
      background: "red",
      items: [
        { icon: "bombe", text: "  Hallo   Welt ", href: "javascript:alert(1)" },
        { icon: "truck", text: "Versand", href: "/versand" },
        { icon: "truck", text: " " },
        null,
      ],
    });
    expect(t.background).toBeNull();
    expect(t.items).toEqual([
      { icon: "", text: "Hallo Welt", href: "" },
      { icon: "truck", text: "Versand", href: "/versand" },
    ]);
  });
  it("meldet Fehler, bevor etwas still wegfällt", () => {
    expect(checkTopbar({ enabled: true, items: [] })).toMatch(/mindestens einen/);
    expect(checkTopbar({ items: [{ text: "" }] })).toMatch(/Text fehlt/);
    expect(checkTopbar({ items: [{ text: "x".repeat(81) }] })).toMatch(/80 Zeichen/);
    expect(checkTopbar({ items: [{ text: "A", href: "javascript:x" }] })).toMatch(/Link/);
    expect(checkTopbar({ items: Array(7).fill({ text: "A" }) })).toMatch(/Höchstens 6/);
    expect(checkTopbar({ enabled: true, items: [{ text: "A", href: "" }] })).toBeNull();
  });
});

describe("Fußzeile", () => {
  it("Copyright ist nie leer und setzt Jahr und Shop ein", () => {
    expect(resolveFooter({ copyright: " " }).copyright).toBe("© {jahr} {shop}");
    expect(copyrightLine("© {jahr} {shop}", "Roboteile", 2027)).toBe("© 2027 Roboteile");
  });
  it("Überschriften dürfen leer sein, soziale Netzwerke brauchen https", () => {
    const f = resolveFooter({
      title1: "",
      social: { instagram: "https://instagram.com/x", facebook: "/x", fremd: "https://x.de" },
    });
    expect(f.title1).toBe("");
    expect(f.title2).toBe("Service");
    expect(f.social).toEqual({ instagram: "https://instagram.com/x" });
    expect(checkFooter({ social: { facebook: "facebook.com/x" } })).toMatch(/Facebook/);
    expect(checkFooter({ social: { facebook: "" } })).toBeNull();
  });
});
