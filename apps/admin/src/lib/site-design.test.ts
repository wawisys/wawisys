/* eslint-disable no-restricted-syntax -- Farbwerte sind hier Testdaten, kein Styling */
import { describe, expect, it } from "vitest";
import { mapTokens } from "./design-import";
import { cssColor, extractDesign, parseCss, parseHtml } from "./site-design";

const BASE = "https://alter-shop.de/";

const DAWN_HTML = `<!doctype html><html><head><title>Alter Shop</title>
<link rel="stylesheet" href="/cdn/shop/t/1/assets/base.css">
<link rel="icon" href="//alter-shop.de/favicon.png">
<meta property="og:image" content="https://alter-shop.de/og.jpg">
<style>:root{--color-base-text:18, 18, 18;--color-base-background-1:255, 252, 245;--color-base-accent-1:176, 64, 32;--font-heading-family:"Playfair Display", serif;--font-body-family:Assistant, sans-serif;--buttons-radius:0px}</style>
<script>window.x = "<header>nicht echt</header>"</script></head>
<body><header class="header header--middle-center"><a href="/"><img src="/logo.png" alt="Alter Shop Logo" class="header__heading-logo"></a>
<nav><a href="/collections/tee">Tee</a><a href="/collections/kaffee">Kaffee</a><a href="/pages/ueber-uns">Über uns</a></nav></header>
<main><h1>Feiner Tee seit 1998</h1><p>${"Text ".repeat(80)}</p></main></body></html>`;

const DAWN_CSS = `.button{background-color:rgb(var(--color-base-accent-1));border-radius:var(--buttons-radius);text-transform:uppercase}
h1,h2{font-family:var(--font-heading-family)}
@media print{body{background:#000}}`;

describe("HTML auslesen", () => {
  it("findet Stylesheets, Logo, Menü, Titel – Skripte zählen nicht", () => {
    const page = parseHtml(DAWN_HTML, BASE);
    expect(page.stylesheets).toEqual(["https://alter-shop.de/cdn/shop/t/1/assets/base.css"]);
    expect(page.logo).toBe("https://alter-shop.de/logo.png");
    expect(page.icon).toBe("https://alter-shop.de/favicon.png");
    expect(page.nav).toEqual(["Tee", "Kaffee", "Über uns"]);
    expect(page.h1).toBe("Feiner Tee seit 1998");
    expect(page.logoCentered).toBe(true);
    expect(page.scriptOnly).toBe(false);
  });

  it("erkennt Seiten, die nur per JavaScript entstehen", () => {
    const page = parseHtml(
      '<html><head><script src="/app.js"></script></head><body><div id="root"></div></body></html>',
      BASE,
    );
    expect(page.scriptOnly).toBe(true);
    const design = extractDesign(page, []);
    expect(design.notes.join(" ")).toMatch(/JavaScript/);
  });
});

describe("CSS auslesen", () => {
  it("löst @media auf, überspringt @font-face und Druck, sammelt @import", () => {
    const { rules, imports } = parseCss(
      `@import url("fonts.css"); @font-face{font-family:X;src:url(x.woff2)} @media (min-width:750px){a{color:red}} @media print{a{color:blue}} /* b{color:green} */ p{margin:0}`,
    );
    expect(imports).toEqual(["fonts.css"]);
    expect(rules.map((r) => r.selectors[0])).toEqual(["a", "p"]);
  });

  it("liest Farben in allen gängigen Schreibweisen", () => {
    expect(cssColor("#ABC")).toBe("#aabbcc");
    expect(cssColor("#11223380")).toBe("#112233");
    expect(cssColor("#1122337f")).toBeNull();
    expect(cssColor("rgba(10, 20, 30, 0.2)")).toBeNull();
    expect(cssColor("rgb(10 20 30 / 90%)")).toBe("#0a141e");
    expect(cssColor("hsl(0, 100%, 50%)")).toBe("#ff0000");
    expect(cssColor("18, 18, 18")).toBe("#121212");
    expect(cssColor("white")).toBe("#ffffff");
    expect(cssColor("transparent")).toBeNull();
  });
});

describe("Design übernehmen", () => {
  it("Shopify-Theme (Dawn): Farben und Schriften aus den Variablen, Knöpfe eckig in Großbuchstaben", () => {
    const page = parseHtml(DAWN_HTML, BASE);
    const design = extractDesign(page, [...page.inlineCss, DAWN_CSS]);
    const mapped = mapTokens(design.tokens);
    expect(mapped.input.brandColor).toBe("#b04020");
    expect(mapped.input.advanced?.colors).toMatchObject({ text: "#121212", background: "#fffcf5" });
    expect(mapped.input.advanced?.headingFont).toBe("Playfair Display");
    expect(mapped.input.radius).toBe("eckig");
    expect(design.theme.advanced).toMatchObject({
      button: { style: "gefuellt", uppercase: true },
      header: { logo: "mitte" },
    });
    expect(design.logo).toBe("https://alter-shop.de/logo.png");
    expect(design.notes.join(" ")).toMatch(/Tee, Kaffee, Über uns/);
  });

  it("Bootstrap/WooCommerce: body-bg ist Hintergrund, nicht Text", () => {
    const css = `:root{--bs-primary:#0d6efd;--bs-body-bg:#ffffff;--bs-body-color:#212529;--bs-border-color:#dee2e6}
      .btn{border-radius:.375rem}`;
    const design = extractDesign(parseHtml("<html><body><p>x</p></body></html>", BASE), [css]);
    const mapped = mapTokens(design.tokens);
    expect(mapped.input.brandColor).toBe("#0d6efd");
    expect(mapped.input.advanced?.colors).toMatchObject({
      background: "#ffffff",
      text: "#212529",
      border: "#dee2e6",
    });
  });

  it("schlichtes CSS ohne Variablen: aus Knöpfen, body, Kopf- und Fußzeile", () => {
    const css = `body{background:#f7f3ee;color:#333333;font-family:"Lora", Georgia, serif}
      h1,h2,h3{font-family:Montserrat, sans-serif;text-transform:uppercase}
      .site-header{background-color:#2d4739}
      .site-footer{background:#1e2f26}
      button,.button{background:#c8553d;border-radius:24px;color:#fff;box-shadow:0 2px 4px rgba(0,0,0,.2)}
      .product-card{box-shadow:0 1px 3px rgba(0,0,0,.1)}`;
    const design = extractDesign(parseHtml("<html><body><p>x</p></body></html>", BASE), [css]);
    const mapped = mapTokens(design.tokens);
    expect(mapped.input).toMatchObject({ brandColor: "#c8553d", radius: "rund" });
    expect(mapped.input.advanced?.colors).toMatchObject({
      background: "#f7f3ee",
      text: "#333333",
      header: "#2d4739",
      footer: "#1e2f26",
    });
    expect(mapped.input.advanced?.bodyFont).toBe("Lora");
    expect(mapped.input.advanced?.card).toEqual({ shadow: "leicht" });
    expect(design.theme.advanced).toMatchObject({
      headingUppercase: true,
      button: { style: "gefuellt", shadow: true },
    });
  });

  it("Praxisfälle: Flatsome/LiteSpeed und Dawn mit Farbschemata", () => {
    // Nachgeladenes Stylesheet, Logo per Lazy-Load, „mitte“ nur auf dem Handy
    const page = parseHtml(
      `<html><head><link rel="preload" as="style" onload="this.rel='stylesheet'" href="/ucss/a.css"></head>
      <body><header id="header"><div class="header-inner logo-left medium-logo-center">
      <img src="data:image/svg+xml;base64,AAA" data-src="/uploads/logo.png" class="header_logo"></div>
      <nav><a href="mailto:hallo@shop.de">hallo@shop.de</a><a href="/blog">Blog</a></nav></header><p>x</p></body></html>`,
      BASE,
    );
    expect(page.stylesheets).toEqual(["https://alter-shop.de/ucss/a.css"]);
    expect(page.logo).toBe("https://alter-shop.de/uploads/logo.png");
    expect(page.logoCentered).toBe(false);
    expect(page.nav).toEqual(["Blog"]);

    // html färbt nur den Rand (boxed), Seite liegt auf #main; Hover zählt nicht
    const flatsome = extractDesign(page, [
      `html{background-color:#5b5b5b} #main{background-color:#fff} body{color:#777}
       :root{--fs-color-primary:#000;--fs-color-secondary:#000;--wp--preset--color--vivid-red:#cf2e2e;--wp-editor-canvas-background:#ddd}
       .header .button{background:#123456} .button:hover{background:#ff0000}`,
    ]);
    const f = mapTokens(flatsome.tokens).input;
    expect(f).toMatchObject({ brandColor: "#000000" });
    expect(f.surfaceColor).toBeUndefined();
    expect(f.advanced?.colors).toMatchObject({ background: "#ffffff", text: "#777777" });
    expect(f.advanced?.colors?.header).toBeUndefined();

    // Dawn: erstes Farbschema wie :root, Knopfgrundfarbe = Hauptfarbe, Knopftext keine Textfarbe
    const dawn = extractDesign(parseHtml("<html><body><p>x</p></body></html>", BASE), [
      `.color-scheme-1{--color-background:255,255,255;--color-foreground:18,18,18;--color-button:51,79,180;--color-button-text:255,255,255;--color-badge-border:18,18,18}
       .color-scheme-2{--color-background:0,0,0}`,
    ]);
    const d = mapTokens(dawn.tokens).input;
    expect(d.brandColor).toBe("#334fb4");
    expect(d.advanced?.colors).toMatchObject({ background: "#ffffff", text: "#121212" });
    expect(d.advanced?.colors?.border).toBeUndefined();
  });
});
