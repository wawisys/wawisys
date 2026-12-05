/* eslint-disable no-restricted-syntax -- Farbwerte sind hier ausgelesene Daten, kein Styling */
import type { ThemeInput } from "./theme-input";

/*
 * Design einer bestehenden Website auslesen (Phase U, Schritt U1). Aus HTML und CSS werden
 * Design-Tokens im W3C-Format und ein paar Theme-Werte – kein fremdes HTML oder CSS landet im
 * Shop (ENTSCHEIDUNGEN 37/47). Die Tokens laufen danach durch dieselbe Zuordnung wie ein
 * Figma-Export (design-import.ts). Bewusst ohne Parser-Bibliothek: Wir brauchen nur Farben,
 * Schriften, Ecken, Logo und ein paar Stilmerkmale, nicht das ganze CSS. Reine Funktionen; das
 * Laden steht in site-design-fetch.ts.
 */

export interface CssRule {
  selectors: string[];
  decls: Record<string, string>;
}

export interface ParsedPage {
  stylesheets: string[];
  inlineCss: string[];
  logo: string | null;
  icon: string | null;
  ogImage: string | null;
  themeColor: string | null;
  title: string | null;
  h1: string | null;
  nav: string[];
  /** Logo steht in der Kopfzeile mittig (Klassen wie „center“, „centered“) */
  logoCentered: boolean;
  /** Seite hat kaum Inhalt im HTML – vermutlich per JavaScript gebaut */
  scriptOnly: boolean;
}

const decode = (text: string) =>
  text
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&nbsp;/g, " ")
    .replace(/&#(\d+);/g, (_, n: string) => String.fromCodePoint(Number(n)));

const stripTags = (html: string) =>
  decode(html.replace(/<[^>]+>/g, " "))
    .replace(/\s+/g, " ")
    .trim();

/** Attribute eines Tags als Objekt (Namen klein) */
function attrs(tag: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const m of tag.matchAll(
    /([a-zA-Z_:][-a-zA-Z0-9_:.]*)\s*=\s*("([^"]*)"|'([^']*)'|([^\s>]+))/g,
  )) {
    out[m[1]!.toLowerCase()] = decode(m[3] ?? m[4] ?? m[5] ?? "");
  }
  return out;
}

function absolute(href: string | undefined, base: string): string | null {
  if (!href || href.startsWith("data:") || href.startsWith("javascript:")) return null;
  try {
    const url = new URL(href, base);
    return url.protocol === "https:" || url.protocol === "http:" ? url.href : null;
  } catch {
    return null;
  }
}

/**
 * Logo auf dem Rechner mittig? Nur ausdrückliche Klassen; Varianten fürs Handy („mobile-center“,
 * „medium-logo-center“) zählen nicht, „left“ geht vor.
 */
function logoCentered(header: string): boolean {
  const classes = [...header.matchAll(/class="([^"]*)"/g)].flatMap((m) => m[1]!.split(/\s+/));
  const left = classes.some((c) =>
    /^(logo[-_]?left|header--(top|middle)-left|logo--left)$/i.test(c),
  );
  const center = classes.some((c) =>
    /^(logo[-_]?(center|centre|middle)|header--(top|middle)-center|header--logo-center|header-logo-center|logo--center)$/i.test(
      c,
    ),
  );
  return center && !left;
}

export function parseHtml(html: string, base: string): ParsedPage {
  const withoutScripts = html.replace(/<script\b[\s\S]*?<\/script>/gi, "");
  const stylesheets: string[] = [];
  let icon: string | null = null;
  for (const m of withoutScripts.matchAll(/<link\b[^>]*>/gi)) {
    const a = attrs(m[0]);
    const rel = (a.rel ?? "").toLowerCase();
    // Auch nachgeladene Stylesheets (LiteSpeed, WP Rocket: rel="preload" as="style")
    const rels = rel.split(/\s+/);
    const sheet = rels.includes("stylesheet") || (rels.includes("preload") && a.as === "style");
    if (sheet && !a.disabled) {
      const href = absolute(a.href, base);
      if (href && (!a.media || !/print/.test(a.media))) stylesheets.push(href);
    }
    if (!icon && /(^|\s)(icon|apple-touch-icon)(\s|$)/.test(rel)) icon = absolute(a.href, base);
  }
  const inlineCss = [...withoutScripts.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/gi)].map(
    (m) => m[1]!,
  );
  const meta = (name: string) => {
    for (const m of withoutScripts.matchAll(/<meta\b[^>]*>/gi)) {
      const a = attrs(m[0]);
      if ((a.property ?? a.name ?? "").toLowerCase() === name) return a.content ?? null;
    }
    return null;
  };

  // Logo: Bild in der Kopfzeile bzw. mit „logo“ im Namen; sonst Schema.org-Logo
  const header =
    /<header\b[\s\S]*?<\/header>/i.exec(withoutScripts)?.[0] ??
    /<[^>]+(?:id|class)="[^"]*header[^"]*"[\s\S]{0,6000}/i.exec(withoutScripts)?.[0] ??
    "";
  const imgs = (scope: string) => [...scope.matchAll(/<img\b[^>]*>/gi)].map((m) => attrs(m[0]));
  const isLogo = (a: Record<string, string>) =>
    /logo/i.test(
      `${a.class ?? ""} ${a.id ?? ""} ${a.alt ?? ""} ${a.src ?? ""} ${a["data-src"] ?? ""}`,
    );
  const logoImg =
    imgs(header).find(isLogo) ?? imgs(withoutScripts).find(isLogo) ?? imgs(header)[0] ?? null;
  const ldLogo = /"logo"\s*:\s*(?:\{[^}]*"url"\s*:\s*)?"([^"]+)"/.exec(html)?.[1];
  // Lazy-Load: das echte Bild steht in data-src, in src nur ein Platzhalter
  const realSrc = (a: Record<string, string> | null) =>
    a
      ? (a["data-src"] ?? a["data-lazy-src"] ?? (a.src?.startsWith("data:") ? undefined : a.src))
      : undefined;
  const logoSrc = realSrc(logoImg) ?? ldLogo;

  const navBlock = /<nav\b[\s\S]*?<\/nav>/i.exec(withoutScripts)?.[0] ?? header;
  const nav = [
    ...new Set(
      [...navBlock.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi)]
        .filter((m) => !/href\s*=\s*["']?(mailto:|tel:)/i.test(m[1]!))
        .map((m) => stripTags(m[2]!))
        .filter((t) => t.length > 1 && t.length <= 40),
    ),
  ].slice(0, 12);

  const body = /<body\b[\s\S]*<\/body>/i.exec(withoutScripts)?.[0] ?? withoutScripts;
  const visibleText = stripTags(body.replace(/<style\b[\s\S]*?<\/style>/gi, ""));
  const h1 = /<h1\b[^>]*>([\s\S]*?)<\/h1>/i.exec(withoutScripts);

  return {
    stylesheets: [...new Set(stylesheets)],
    inlineCss,
    logo: absolute(logoSrc, base),
    icon,
    ogImage: absolute(meta("og:image") ?? undefined, base),
    themeColor: meta("theme-color"),
    title: (() => {
      const t = /<title\b[^>]*>([\s\S]*?)<\/title>/i.exec(withoutScripts);
      return t ? stripTags(t[1]!) || null : null;
    })(),
    h1: h1 ? stripTags(h1[1]!) || null : null,
    nav,
    logoCentered: logoCentered(header),
    scriptOnly: visibleText.length < 200,
  };
}

/* ---------------- CSS ---------------- */

/** Regeln aus einem Stylesheet; @media/@supports werden aufgelöst, @font-face u. Ä. übersprungen */
export function parseCss(css: string): { rules: CssRule[]; imports: string[] } {
  const text = css.replace(/\/\*[\s\S]*?\*\//g, "");
  const rules: CssRule[] = [];
  const imports: string[] = [];
  let i = 0;
  const walk = (end: number) => {
    while (i < end) {
      const open = text.indexOf("{", i);
      const semi = text.indexOf(";", i);
      if (open === -1 || open >= end) {
        // Rest ohne Block: höchstens noch @import-Zeilen
        for (const m of text.slice(i, end).matchAll(/@import\s+(?:url\()?["']?([^"')\s;]+)/g))
          imports.push(m[1]!);
        i = end;
        return;
      }
      // @import/@charset vor dem nächsten Block
      if (semi !== -1 && semi < open && /^\s*@/.test(text.slice(i, semi))) {
        const statement = text.slice(i, semi);
        const m = /@import\s+(?:url\()?["']?([^"')\s;]+)/.exec(statement);
        if (m) imports.push(m[1]!);
        i = semi + 1;
        continue;
      }
      const prelude = text.slice(i, open).trim();
      // passende schließende Klammer
      let depth = 1;
      let j = open + 1;
      while (j < end && depth > 0) {
        const c = text[j];
        if (c === "{") depth++;
        else if (c === "}") depth--;
        j++;
      }
      const close = j - 1;
      if (prelude.startsWith("@")) {
        if (
          /^@(media|supports|layer|container|document)\b/i.test(prelude) &&
          !/print/i.test(prelude)
        ) {
          i = open + 1;
          walk(close);
        }
        i = close + 1;
        continue;
      }
      const decls: Record<string, string> = {};
      for (const part of text.slice(open + 1, close).split(";")) {
        const colon = part.indexOf(":");
        if (colon <= 0) continue;
        const name = part.slice(0, colon).trim().toLowerCase();
        const value = part
          .slice(colon + 1)
          .replace(/!important/i, "")
          .trim();
        if (name && value) decls[name] = value;
      }
      const selectors = prelude
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
      if (selectors.length > 0 && Object.keys(decls).length > 0) rules.push({ selectors, decls });
      i = close + 1;
    }
  };
  walk(text.length);
  return { rules, imports };
}

/* ---------------- Farben ---------------- */

const NAMED: Record<string, string> = {
  white: "#ffffff",
  black: "#000000",
  red: "#ff0000",
  green: "#008000",
  blue: "#0000ff",
  navy: "#000080",
  gray: "#808080",
  grey: "#808080",
  silver: "#c0c0c0",
  orange: "#ffa500",
  teal: "#008080",
};

const hex2 = (n: number) =>
  Math.max(0, Math.min(255, Math.round(n)))
    .toString(16)
    .padStart(2, "0");

function hslToHex(h: number, s: number, l: number): string {
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) => {
    const k = (n + h / 30) % 12;
    return l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1));
  };
  return `#${hex2(f(0) * 255)}${hex2(f(8) * 255)}${hex2(f(4) * 255)}`;
}

/** Erste deckende Farbe in einem Wert als #rrggbb; durchsichtig (< 50 %) zählt nicht */
export function cssColor(value: string): string | null {
  const v = value.trim().toLowerCase();
  // Shopify-Themes (Dawn): „18, 18, 18“ als Bausteine für rgb(var(--color-…))
  const triplet = /^(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})$/.exec(v);
  if (triplet)
    return `#${hex2(Number(triplet[1]))}${hex2(Number(triplet[2]))}${hex2(Number(triplet[3]))}`;
  const hex = /#([0-9a-f]{3,8})\b/.exec(v);
  if (hex) {
    let h = hex[1]!;
    if (h.length === 3 || h.length === 4) {
      if (h.length === 4 && parseInt(h[3]! + h[3]!, 16) < 128) return null;
      h = h
        .slice(0, 3)
        .split("")
        .map((c) => c + c)
        .join("");
    } else if (h.length === 8) {
      if (parseInt(h.slice(6), 16) < 128) return null;
      h = h.slice(0, 6);
    } else if (h.length !== 6) return null;
    return `#${h}`;
  }
  const rgb = /rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)(?:[\s,/]+([\d.]+%?))?\s*\)/.exec(v);
  if (rgb) {
    const alpha = rgb[4] ? (rgb[4].endsWith("%") ? parseFloat(rgb[4]) / 100 : Number(rgb[4])) : 1;
    if (alpha < 0.5) return null;
    return `#${hex2(Number(rgb[1]))}${hex2(Number(rgb[2]))}${hex2(Number(rgb[3]))}`;
  }
  const hsl =
    /hsla?\(\s*([\d.]+)(?:deg)?[\s,]+([\d.]+)%[\s,]+([\d.]+)%(?:[\s,/]+([\d.]+%?))?\s*\)/.exec(v);
  if (hsl) {
    const alpha = hsl[4] ? (hsl[4].endsWith("%") ? parseFloat(hsl[4]) / 100 : Number(hsl[4])) : 1;
    if (alpha < 0.5) return null;
    return hslToHex(Number(hsl[1]), Number(hsl[2]) / 100, Number(hsl[3]) / 100);
  }
  const word = /^[a-z]+$/.exec(v.split(/\s+/)[0] ?? "");
  return word ? (NAMED[word[0]] ?? null) : null;
}

/** var(--x, Ersatz) auflösen – bis zu vier Ebenen */
function resolveVars(value: string, vars: Map<string, string>, depth = 0): string {
  if (depth > 4 || !value.includes("var(")) return value;
  const next = value.replace(
    /var\(\s*(--[\w-]+)\s*(?:,\s*([^)]*))?\)/g,
    (_, name: string, fallback?: string) => vars.get(name) ?? fallback ?? "",
  );
  return resolveVars(next, vars, depth + 1);
}

/* ---------------- Zusammenführen ---------------- */

/*
 * Gemeint ist immer das Element selbst (letzter Teil des Selektors), nicht etwas darin –
 * „.header .button“ ist ein Knopf, keine Kopfzeile. Zustände (:hover …) zählen nicht.
 */
const subject = (names: string[]) =>
  // Vorn: Anfang, Kombinator oder (bei .klasse/#id/[attr]) ein zusammengesetzter Selektor wie
  // „div.header“ – aber nicht „.page-header“, das ist ein anderer Name
  new RegExp(`(?:^|[\\s>+~]|(?<=[\\w\\])])(?=[.#\\[]))(?:${names.join("|")})$`, "i");
const ROOT = /^(:root|html|body|html\s+body|\.page|#page|main)$/i;
const HEADING = subject([
  "h1",
  "h2",
  "h3",
  "\\.h1",
  "\\.h2",
  "\\.heading",
  "\\.title",
  "\\.headline",
]);
const BUTTON = subject([
  "button",
  "\\.btn",
  "\\.button",
  "\\[type=[\"']?submit[\"']?\\]",
  "\\.add-to-cart",
  "\\.product-form__submit",
  "\\.single_add_to_cart_button",
  "\\.btn-primary",
  "\\.btn-buy",
]);
const HEADER = subject([
  "header",
  "#header",
  "\\.header",
  "\\.site-header",
  "\\.header-main",
  "\\.header-wrapper",
  "\\.header-bg-color",
  "\\.navbar",
  "\\.main-header",
]);
const FOOTER = subject([
  "footer",
  "#footer",
  "\\.footer",
  "\\.site-footer",
  "\\.main-footer",
  "\\.footer-wrapper",
]);
const CARD = subject([
  "\\.card",
  "\\.product-card",
  "\\.product-item",
  "\\.product-tile",
  "\\.grid-product",
  "\\.product-box",
  "ul\\.products li",
]);
const LINK = /^(a|a:link|body a|p a)$/i;
/** Variablen einzelner Bausteine – passen zu keiner Rolle der ganzen Seite */
const COMPONENT =
  /(^|\.)(badge|input|field|form|overlay|contrast|hover|focus|active|disabled|sale|error|danger|success|warning|alert|info|star|rating|shadow|gradient|placeholder|selection|scrollbar|tooltip|modal|drawer|popup|popover|menu|dropdown|icon|social|swatch|price|announcement|notification)(\.|$)/;

/** Inhaltsbereich der Seite – vor html, das bei „boxed“-Layouts nur den Rand färbt */
const CONTENT = /^(main|#main|#wrapper|\.page-wrapper|#page|\.site|\.site-content|#content)$/i;
const STATE =
  /:(hover|focus|active|visited|disabled|focus-visible|focus-within)|::?(before|after|placeholder|selection)/i;
/** WordPress-Standardpalette und Verläufe – kein Design des Shops */
const WP_DEFAULTS =
  /^--wp--preset--(color--(black|cyan-bluish-gray|white|pale-pink|vivid-red|luminous-vivid-orange|luminous-vivid-amber|light-green-cyan|vivid-green-cyan|pale-cyan-blue|vivid-cyan-blue|vivid-purple)$|gradient--)/;

/** Häufigster Wert, bei Gleichstand der spätere (CSS: später gewinnt) */
function mostCommon(values: string[]): string | null {
  const counts = new Map<string, number>();
  for (const v of values) counts.set(v, (counts.get(v) ?? 0) + 1);
  let best: string | null = null;
  let bestCount = 0;
  for (const v of values) {
    const c = counts.get(v)!;
    if (c >= bestCount) {
      best = v;
      bestCount = c;
    }
  }
  return best;
}

export interface SiteDesign {
  /** W3C Design Tokens für mapTokens */
  tokens: Record<string, unknown>;
  /** Was sich direkt als Theme sagen lässt (Knöpfe, Großbuchstaben, Logo-Lage) */
  theme: ThemeInput;
  /** Gefundenes zum Mitnehmen (Logo) und Hinweise für den Bericht */
  logo: string | null;
  found: string[];
  notes: string[];
}

export function extractDesign(page: ParsedPage, sheets: string[]): SiteDesign {
  const rules = sheets
    .flatMap((css) => parseCss(css).rules)
    .map((r) => ({ ...r, selectors: r.selectors.filter((sel) => !STATE.test(sel)) }))
    .filter((r) => r.selectors.length > 0);
  const vars = new Map<string, string>();
  for (const r of rules) {
    // Farbschemata (Shopify Dawn: .color-scheme-1, ältere: .color-background-1) gelten wie :root;
    // nur das erste Schema – weitere sind Abschnitte mit anderer Farbe
    const scheme = r.selectors.some((s) =>
      /^\.(color-scheme-1|color-background-1|scheme-1)$/.test(s),
    );
    if (!scheme && !r.selectors.some((s) => ROOT.test(s))) continue;
    for (const [k, v] of Object.entries(r.decls))
      if (k.startsWith("--") && !(scheme && vars.has(`${k}@scheme`))) {
        vars.set(k, v);
        if (scheme) vars.set(`${k}@scheme`, "");
      }
  }
  for (const k of [...vars.keys()]) if (k.endsWith("@scheme")) vars.delete(k);
  for (const [k, v] of vars) vars.set(k, resolveVars(v, vars));
  const value = (r: CssRule, prop: string) => {
    const v = r.decls[prop];
    return v === undefined ? undefined : resolveVars(v, vars);
  };
  const collect = (selector: RegExp, props: string[], parse: (v: string) => string | null) =>
    rules
      .filter((r) => r.selectors.some((s) => selector.test(s)))
      .flatMap((r) => props.map((p) => value(r, p)))
      .filter((v): v is string => v !== undefined)
      .map(parse)
      .filter((v): v is string => v !== null);

  const tokens: Record<string, Record<string, unknown>> = { color: {}, font: {}, radius: {} };
  const color = tokens.color!;
  const found: string[] = [];
  const notes: string[] = [];

  // 1. Benannte CSS-Variablen – die sind meist das Design-System des Themes
  for (const [name, raw] of vars) {
    if (WP_DEFAULTS.test(name) || /editor|admin/.test(name)) continue;
    const path = name
      .replace(/^--/, "")
      .replace(/^(wp--preset--|bs-|wc-|theme-|global-|g-)/, "")
      .replace(/-+/g, ".")
      .toLowerCase()
      // „body-bg“ ist der Hintergrund, „body-color“ der Text (Bootstrap)
      .replace(/(^|\.)body\.(bg|background)(\.|$)/, "$1background$3")
      .replace(/(^|\.)body\.(color|text)(\.|$)/, "$1text$3");
    // Bausteine (Badges, Eingabefelder, Zustände …) haben keine Rolle für die ganze Seite
    if (COMPONENT.test(path)) continue;
    // Knopf: Grundfarbe wird Hauptfarbe; Knopftext, Kontur und Zweitknopf zählen nicht
    if (/(^|\.)(button|btn)(\.|$)/.test(path)) {
      if (/text|label|foreground|fg|border|outline|secondary|shadow/.test(path)) continue;
      const c = cssColor(raw);
      if (c && !color["var.brand.button"])
        color["var.brand.button"] = { $type: "color", $value: c };
      continue;
    }
    const c = cssColor(raw);
    if (
      c &&
      /colou?r|primary|brand|accent|background|bg|text|foreground|border|header|footer|surface/.test(
        path,
      )
    ) {
      color[`var.${path}`] = { $type: "color", $value: c };
    } else if (
      /font.*family|family.*font|^font\.(heading|body|primary|secondary)$/.test(path) &&
      /[a-z]/i.test(raw)
    ) {
      tokens.font![`var.${path}`] = { $type: "fontFamily", $value: raw };
    } else if (/radius|rounded/.test(path) && /^\d/.test(raw.trim())) {
      tokens.radius![`var.${path}`] = { $type: "dimension", $value: raw.trim() };
    }
  }
  // „secondary“ gleich „primary“ (z. B. Flatsome) sagt nichts über eine Fläche – weglassen
  const primary = Object.entries(color).find(([k]) => /primary|brand/.test(k))?.[1] as
    { $value: string } | undefined;
  for (const [k, v] of Object.entries(color)) {
    if (/secondary/.test(k) && primary && (v as { $value: string }).$value === primary.$value)
      delete color[k];
  }
  const fromVars = Object.keys(color).length;
  if (fromVars > 0) found.push(`${fromVars} Farben aus CSS-Variablen des Themes`);

  // 2. Aus den Regeln – nur, wo die Variablen nichts hergeben
  const hasVar = (pattern: RegExp) => Object.keys(color).some((k) => pattern.test(k));
  const put = (path: string, values: string[], label: string) => {
    const v = mostCommon(values);
    if (!v) return;
    color[path] = { $type: "color", $value: v };
    found.push(`${label}: ${v}`);
  };
  // body vor html/:root/main – html trägt bei „boxed“-Layouts nur die Farbe rundherum
  const bodyFirst = (props: string[]) => {
    for (const scope of [/^(html\s+)?body$/i, CONTENT, ROOT]) {
      const found = collect(scope, props, cssColor);
      if (found.length > 0) return found;
    }
    return [];
  };
  if (!hasVar(/primary|brand|accent/)) {
    const buttons = collect(BUTTON, ["background-color", "background"], cssColor).filter(
      (c) => c !== "#ffffff" && c !== "#000000",
    );
    const links = collect(LINK, ["color"], cssColor);
    const brand = buttons.length > 0 ? buttons : links.length > 0 ? links : [];
    if (brand.length > 0)
      put(
        "brand",
        brand,
        buttons.length > 0 ? "Hauptfarbe aus den Knöpfen" : "Hauptfarbe aus den Links",
      );
    else if (page.themeColor && cssColor(page.themeColor))
      put("brand", [cssColor(page.themeColor)!], "Hauptfarbe aus theme-color");
  }
  if (!hasVar(/(^|\.)(background|bg)(\.|$)/))
    put("background", bodyFirst(["background-color", "background"]), "Hintergrund");
  if (!hasVar(/(^|\.)(text|foreground)(\.|$)/)) put("text", bodyFirst(["color"]), "Text");
  if (!hasVar(/header/)) {
    const header = collect(HEADER, ["background-color", "background"], cssColor);
    if (header.length > 0) {
      color.header = { background: { $type: "color", $value: mostCommon(header)! } };
      found.push(`Kopfzeile: ${mostCommon(header)}`);
    }
  }
  if (!hasVar(/footer/)) {
    const footer = collect(FOOTER, ["background-color", "background"], cssColor);
    if (footer.length > 0) {
      color.footer = { background: { $type: "color", $value: mostCommon(footer)! } };
      found.push(`Fußzeile: ${mostCommon(footer)}`);
    }
  }

  // Schriften
  const family = (v: string) => {
    const first = v.split(",")[0]!.replace(/["']/g, "").trim();
    return first &&
      !/^(inherit|initial|unset|var\(|-apple-system|system-ui|sans-serif|serif|monospace|cursive|ui-sans-serif|ui-serif|blinkmacsystemfont)$|^var\(/i.test(
        first,
      )
      ? v
      : null;
  };
  const fonts = (selector: RegExp) =>
    [
      ...collect(selector, ["font-family"], family),
      ...rules
        .filter((r) => r.selectors.some((s) => selector.test(s)))
        .map((r) => value(r, "font"))
        .filter((v): v is string => Boolean(v && /,/.test(v)))
        .map((v) => family(v.replace(/^.*?\d[\w.%/ ]*\s+/, ""))),
    ].filter((v): v is string => v !== null);
  const hasFontVar = (pattern: RegExp) => Object.keys(tokens.font!).some((k) => pattern.test(k));
  const bodyFont = mostCommon(fonts(ROOT));
  const headingFont = mostCommon(fonts(HEADING));
  if (bodyFont && !hasFontVar(/body|text|base|primary/))
    tokens.font!.body = { $type: "fontFamily", $value: bodyFont };
  if (headingFont && headingFont !== bodyFont && !hasFontVar(/heading|display|title/))
    tokens.font!.heading = { $type: "fontFamily", $value: headingFont };

  // Ecken der Knöpfe
  const radius = mostCommon(
    collect(BUTTON, ["border-radius"], (v) =>
      /^\d+(\.\d+)?(px|rem)$/.test(v.trim().split(/\s+/)[0]!) ? v.trim().split(/\s+/)[0]! : null,
    ),
  );
  if (radius && Object.keys(tokens.radius!).length === 0) {
    tokens.radius!.button = { $type: "dimension", $value: radius };
  }

  // Schatten auf Karten
  const cardShadow = collect(CARD, ["box-shadow"], (v) => (v && v !== "none" ? v : null));
  if (cardShadow.length > 0)
    tokens.shadow = { card: { $type: "shadow", $value: mostCommon(cardShadow) } };

  // Direkt als Theme: Knopfstil, Großbuchstaben, Logo mittig
  const theme: ThemeInput = {};
  const advanced: NonNullable<ThemeInput["advanced"]> = {};
  const buttonRules = rules.filter((r) => r.selectors.some((s) => BUTTON.test(s)));
  const buttonFilled = buttonRules.some((r) => {
    const bg = value(r, "background-color") ?? value(r, "background");
    return bg !== undefined && cssColor(bg) !== null;
  });
  const buttonOutlined = buttonRules.some((r) => {
    const bg = value(r, "background-color") ?? value(r, "background");
    return (bg === "transparent" || bg === "none") && /solid/.test(value(r, "border") ?? "");
  });
  const button: NonNullable<typeof advanced.button> = {};
  if (buttonOutlined && !buttonFilled) button.style = "kontur";
  else if (buttonFilled) button.style = "gefuellt";
  if (buttonRules.some((r) => value(r, "text-transform") === "uppercase")) button.uppercase = true;
  if (buttonRules.some((r) => (value(r, "box-shadow") ?? "none") !== "none")) button.shadow = true;
  if (Object.keys(button).length > 0) advanced.button = button;
  if (
    rules.some(
      (r) => r.selectors.some((s) => HEADING.test(s)) && value(r, "text-transform") === "uppercase",
    )
  )
    advanced.headingUppercase = true;
  if (page.logoCentered) advanced.header = { logo: "mitte" };
  if (Object.keys(advanced).length > 0) theme.advanced = advanced;

  if (page.logo) found.push("Logo gefunden");
  if (page.nav.length > 0)
    notes.push(
      `Menü der alten Seite: ${page.nav.join(", ")} – die Kategorien kommen mit dem Artikel-Umzug`,
    );
  if (page.scriptOnly)
    notes.push(
      "Die Seite wird größtenteils per JavaScript aufgebaut – es ließ sich nur wenig auslesen. Die wawisys-Vorlage oder ein Theme-Export ist hier oft der bessere Start.",
    );
  if (Object.keys(color).length === 0 && !tokens.font!.body)
    notes.push(
      "Keine Farben oder Schriften gefunden – vermutlich werden die Stylesheets per JavaScript nachgeladen.",
    );
  return { tokens, theme, logo: page.logo, found, notes };
}
