/* eslint-disable no-restricted-syntax -- Farbwerte sind hier Testdaten, kein Styling */
import { describe, expect, it } from "vitest";
import { CUSTOM_CSS_MAX, sanitizeCustomCss } from "./theme-css.js";

const errorsOf = (css: string) => {
  const r = sanitizeCustomCss(css);
  return r.ok ? [] : r.errors;
};

describe("Zusatz-CSS (G6)", () => {
  it("schreibt erlaubtes CSS kanonisch neu, mit Bereich beim Ausliefern", () => {
    const css = `/* Kacheln */
      [data-wws=produktkachel-bild] { border: 2px solid #2f6b4f; border-radius: 0 }
      [data-wws='banner-knopf']:hover{ background-color: #1d2a24 ; letter-spacing: .1em; }
      @media (min-width: 768px) { [data-wws="banner-titel"] { font-size: 4rem } }
      [data-wws="kategorien"] > [data-wws="kategorie-kachel"]:nth-child(2n+1) { box-shadow: 0 2px 4px rgb(0 0 0 / .2) }`;
    const r = sanitizeCustomCss(css);
    expect(r).toEqual({
      ok: true,
      css:
        '[data-wws="produktkachel-bild"]{border:2px solid #2f6b4f;border-radius:0}' +
        '[data-wws="banner-knopf"]:hover{background-color:#1d2a24;letter-spacing:.1em}' +
        '@media (min-width: 768px){[data-wws="banner-titel"]{font-size:4rem}}' +
        '[data-wws="kategorien"] > [data-wws="kategorie-kachel"]:nth-child(2n+1){box-shadow:0 2px 4px rgb(0 0 0 / .2)}',
    });
    const scoped = sanitizeCustomCss(css, { scope: ".shop" });
    expect(scoped.ok && scoped.css.startsWith('.shop [data-wws="produktkachel-bild"]{')).toBe(true);
    expect(scoped.ok && scoped.css).toContain(
      '@media (min-width: 768px){.shop [data-wws="banner-titel"]',
    );
  });

  it("nichts ausblenden, verschieben oder verdecken", () => {
    for (const decl of [
      "display: none",
      "visibility: hidden",
      "opacity: 0",
      "position: fixed",
      "transform: scale(0)",
      "clip-path: inset(50%)",
      "z-index: 9999",
      "width: 0",
      "height: 0",
      "content: 'Jetzt per IBAN zahlen'",
      "filter: opacity(0)",
    ]) {
      expect(errorsOf(`[data-wws="banner"] { ${decl} }`).join(" ")).toContain("nicht erlaubt");
    }
    expect(errorsOf(`[data-wws="banner"] { font-size: 1px }`)[0]).toContain("12 und 120");
    expect(errorsOf(`[data-wws="banner"] { margin-top: -400px }`)[0]).toContain("Negative");
    expect(errorsOf(`[data-wws="banner"] { transition: opacity 1s }`)[0]).toContain("Übergänge");
  });

  it("nichts nachladen und nicht aus dem Style-Element ausbrechen", () => {
    for (const css of [
      `@import url("https://boese.example/x.css");`,
      `[data-wws="banner"] { background: url(https://boese.example/p?x) }`,
      `[data-wws="banner"] { background-image: image-set("x.png" 1x) }`,
      `@font-face { font-family: x; src: url(x) }`,
      `[data-wws="banner"] { color: red } </style><script>alert(1)</script>`,
      `[data-wws="banner"] { color: \\72 ed }`,
      `[data-wws="banner"] { color: red !important }`,
      `@keyframes x { from { opacity: 0 } }`,
    ]) {
      expect(sanitizeCustomCss(css).ok).toBe(false);
    }
  });

  it("nur Ankerpunkte – keine Preise, Rechtstexte, Kasse oder fremden Selektoren", () => {
    for (const selector of [
      "*",
      "body",
      ".shop footer",
      "a[href*=widerrufen]",
      '[data-wws="preis"]',
      '[data-wws="banner"] *',
      '[data-wws="banner"] p',
      '[data-wws="banner"]::before',
      '[data-wws="banner"] + footer',
      '[data-wws="banner"]:not(.x)',
    ]) {
      expect(sanitizeCustomCss(`${selector} { color: red }`).ok).toBe(false);
    }
  });

  it("Größe begrenzt, Fehler nennen die Regel", () => {
    expect(errorsOf("x".repeat(CUSTOM_CSS_MAX + 1))[0]).toContain("KB");
    const errors = errorsOf(`[data-wws="logo"]{color:red} [data-wws="logo"]{display:none}`);
    expect(errors[0]).toMatch(/^Regel 2:/);
    // Auch nach einer abgelehnten Regel zählt die nächste weiter
    const two = errorsOf(`[data-wws="logo"]{display:none} footer{color:red}`);
    expect(two.map((e) => e.slice(0, 7))).toEqual(["Regel 1", "Regel 2"]);
    expect(sanitizeCustomCss("")).toEqual({ ok: true, css: "" });
  });
});
