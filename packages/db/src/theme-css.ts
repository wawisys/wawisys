/*
 * Zusatz-CSS der Shops (Sprint G6, ENTSCHEIDUNGEN 43) – nur in den Tarifen Shop und Team.
 *
 * Kein freies CSS: Die Eingabe wird zerlegt und nur das Erlaubte neu geschrieben. Erlaubt sind
 * Regeln auf feste Ankerpunkte (`[data-wws="…"]`, CSS_ANCHORS) und eine Liste von Eigenschaften,
 * mit denen sich nichts ausblenden, verdecken, verschieben oder nachladen lässt (keine display,
 * position, opacity, transform, content, url(), @import …). Preise, Rechtstexte, Widerruf,
 * Cookie-Banner, Warenkorb und Kasse haben keine Ankerpunkte; die Kasse lädt das CSS gar nicht.
 * Shops liegen auf derselben Site wie der Admin – deshalb so streng.
 *
 * Geprüft wird beim Speichern (Admin, Claude) und noch einmal beim Ausliefern (resolveAdvanced).
 */

/** Ankerpunkte im Shop – Name → Beschreibung. Umbenennen bricht Shops: Test in der Storefront. */
export const CSS_ANCHORS = {
  "top-leiste": "Top-Leiste über der Kopfzeile",
  kopfzeile: "Kopfzeile (ganze Leiste)",
  logo: "Logo bzw. Shopname",
  menue: "Menü der Kategorien (am Rechner)",
  "warenkorb-knopf": "Knopf zum Warenkorb",
  banner: "Banner der Startseite",
  "banner-titel": "Überschrift im Banner",
  "banner-text": "Text im Banner",
  "banner-knopf": "Knopf im Banner",
  vorteile: "Vorteile-Leiste",
  kategorien: "Abschnitt Kategorien",
  "kategorie-kachel": "Kachel einer Kategorie",
  neuheiten: "Abschnitt Neuheiten",
  "abschnitt-titel": "Überschriften der Abschnitte",
  textblock: "Textblock der Startseite",
  "produktkachel-bild": "Bild einer Artikelkachel",
  "produktkachel-titel": "Name in einer Artikelkachel",
  "produkt-titel": "Artikelname auf der Produktseite",
  "produkt-nummern": "Hersteller- und Artikelnummern auf der Produktseite",
  suche: "Suchfeld",
  "suche-abschnitt": "Abschnitt Suche",
  "suche-beispiele": "Links unter dem großen Suchfeld",
  "kaufen-knopf": "„In den Warenkorb“ auf der Produktseite",
  laufband: "Laufband (Abschnitt, Phase W)",
  badge: "Badge in Banner und Kacheln",
  aktionsbanner: "Aktionsbanner",
  "bild-text": "Bild mit Text",
  video: "Video (Abschnitt)",
  akkordeon: "Akkordeon / FAQ",
  "seo-faq": "Häufige Fragen aus dem SEO-Bereich",
  schritte: "Schritte",
  logos: "Logo-Leiste",
  kundenstimmen: "Kundenstimmen",
  "wort-wechsler": "Wort-Wechsler",
  newsletter: "Newsletter",
  kontaktformular: "Kontaktformular",
  boxen: "Boxen-Kacheln",
  showcase: "Produkt-Showcase",
  artikelliste: "Artikelliste mit Filtern",
  "produkt-slider": "Artikel-Auswahl als Slider",
  bewertungen: "Abschnitt Bewertungen (echte Bewertungen, R5)",
  "bewertungs-siegel": "Schwebendes Bewertungs-Siegel",
  fusszeile: "Fußzeile",
} as const;
export type CssAnchor = keyof typeof CSS_ANCHORS;

export const CUSTOM_CSS_MAX = 20_000;

/** Eigenschaften, die nichts verstecken oder nachladen können */
const PROPERTIES = new Set([
  "color",
  "background-color",
  "background-image",
  "background",
  "border",
  "border-top",
  "border-right",
  "border-bottom",
  "border-left",
  "border-color",
  "border-width",
  "border-style",
  "border-radius",
  "box-shadow",
  "text-shadow",
  "font-family",
  "font-weight",
  "font-style",
  "font-size",
  "letter-spacing",
  "line-height",
  "text-transform",
  "text-decoration",
  "text-decoration-color",
  "text-underline-offset",
  "text-align",
  "padding",
  "padding-top",
  "padding-right",
  "padding-bottom",
  "padding-left",
  "margin",
  "margin-top",
  "margin-right",
  "margin-bottom",
  "margin-left",
  "gap",
  "row-gap",
  "column-gap",
  "outline",
  "outline-color",
  "outline-offset",
  "transition",
]);

const PSEUDO = String.raw`(?::(?:hover|focus-visible|active|first-child|last-child|nth-child\((?:\d+|odd|even|\d*n(?:\+\d+)?)\)))?`;
const COMPOUND = String.raw`\[data-wws=(?:"([a-z-]+)"|'([a-z-]+)'|([a-z-]+))\]${PSEUDO}`;
const COMPOUND_RE = new RegExp(`^${COMPOUND}`);
const MEDIA_RE =
  /^@media\s*(\(\s*(?:min|max)-width\s*:\s*\d{2,4}px\s*\)(?:\s+and\s+\(\s*(?:min|max)-width\s*:\s*\d{2,4}px\s*\))?)$/i;

export type CustomCssResult = { ok: true; css: string } | { ok: false; errors: string[] };

interface Rule {
  selectors: string[];
  declarations: [string, string][];
}

/** Ein Selektor aus Ankerpunkten, kanonisch mit doppelten Anführungszeichen */
function checkSelector(raw: string, errors: string[], where: string): string | null {
  let rest = raw.trim();
  const parts: string[] = [];
  while (rest.length > 0) {
    const m = COMPOUND_RE.exec(rest);
    if (!m) {
      errors.push(
        `${where}: Selektor „${raw.trim().slice(0, 60)}“ – nur Ankerpunkte wie [data-wws="banner"] erlaubt, optional mit :hover, :focus-visible, :nth-child(…).`,
      );
      return null;
    }
    const anchor = m[1] ?? m[2] ?? m[3]!;
    if (!Object.hasOwn(CSS_ANCHORS, anchor)) {
      errors.push(`${where}: Unbekannter Ankerpunkt „${anchor}“.`);
      return null;
    }
    const pseudo = m[0].slice(m[0].indexOf("]") + 1);
    parts.push(`[data-wws="${anchor}"]${pseudo}`);
    rest = rest.slice(m[0].length);
    const comb = /^\s*>\s*|^\s+/.exec(rest);
    if (comb) {
      if (rest.slice(comb[0].length).length === 0) break;
      parts.push(comb[0].includes(">") ? ">" : " ");
      rest = rest.slice(comb[0].length);
    } else if (rest.length > 0) {
      errors.push(`${where}: Selektor „${raw.trim().slice(0, 60)}“ ist nicht erlaubt.`);
      return null;
    }
  }
  return parts.join("").replace(/>/g, " > ").replace(/\s+/g, " ").trim();
}

function fontSizeOk(value: string): boolean {
  const m = /^(\d+(?:\.\d+)?)(px|rem|em|%)$/.exec(value);
  if (!m) return false;
  const n = Number(m[1]);
  const px = m[2] === "px" ? n : m[2] === "%" ? (n / 100) * 16 : n * 16;
  return px >= 12 && px <= 120;
}

function checkDeclaration(prop: string, value: string, errors: string[], where: string): boolean {
  if (!PROPERTIES.has(prop)) {
    errors.push(
      `${where}: Eigenschaft „${prop}“ ist nicht erlaubt (erlaubt sind Farben, Rahmen, Schatten, Schrift und Abstände).`,
    );
    return false;
  }
  const lower = value.toLowerCase();
  if (value.length === 0 || value.length > 300) {
    errors.push(`${where}: Wert für „${prop}“ fehlt oder ist zu lang.`);
    return false;
  }
  if (/url\(|image-set|image\(|element\(|expression|!important|@|[{}<>\\]/.test(lower)) {
    errors.push(
      `${where}: „${prop}: ${value.slice(0, 40)}“ – keine Bilder/Adressen, kein !important.`,
    );
    return false;
  }
  if ((value.match(/"/g)?.length ?? 0) % 2 !== 0 || (value.match(/'/g)?.length ?? 0) % 2 !== 0) {
    errors.push(`${where}: Anführungszeichen in „${prop}“ nicht geschlossen.`);
    return false;
  }
  if (prop !== "font-family" && /["']/.test(value)) {
    errors.push(`${where}: Anführungszeichen nur bei font-family.`);
    return false;
  }
  if (prop === "font-size" && !fontSizeOk(lower)) {
    errors.push(`${where}: Schriftgröße zwischen 12 und 120 px (auch in rem/em/%).`);
    return false;
  }
  if (prop.startsWith("margin") && /-\d|-\./.test(lower)) {
    errors.push(`${where}: Negative Abstände (margin) sind nicht erlaubt.`);
    return false;
  }
  if (prop === "line-height" && /^\d+(\.\d+)?$/.test(lower) && Number(lower) < 1) {
    errors.push(`${where}: Zeilenhöhe mindestens 1.`);
    return false;
  }
  if (prop === "transition" && /(display|visibility|opacity|transform|position)/.test(lower)) {
    errors.push(`${where}: Übergänge nur für erlaubte Eigenschaften.`);
    return false;
  }
  return true;
}

/** Regeln eines Abschnitts; `seen` zählt alle, auch abgelehnte – für „Regel n“ in den Meldungen */
function parseRules(
  source: string,
  errors: string[],
  offset: number,
): { rules: Rule[]; seen: number } {
  const rules: Rule[] = [];
  let i = 0;
  let index = offset;
  while (i < source.length) {
    while (i < source.length && /\s/.test(source[i]!)) i++;
    if (i >= source.length) break;
    const open = source.indexOf("{", i);
    if (open < 0) {
      errors.push(`Regel ${index + 1}: „{“ fehlt.`);
      break;
    }
    const close = source.indexOf("}", open);
    if (close < 0) {
      errors.push(`Regel ${index + 1}: „}“ fehlt.`);
      break;
    }
    const where = `Regel ${++index}`;
    const selectorText = source.slice(i, open);
    const body = source.slice(open + 1, close);
    if (body.includes("{")) {
      errors.push(`${where}: Verschachtelte Regeln sind nicht erlaubt.`);
      i = close + 1;
      continue;
    }
    const selectors = selectorText
      .split(",")
      .map((s) => checkSelector(s, errors, where))
      .filter((s): s is string => s !== null);
    const declarations: [string, string][] = [];
    for (const part of body.split(";")) {
      if (part.trim() === "") continue;
      const colon = part.indexOf(":");
      if (colon < 0) {
        errors.push(
          `${where}: „${part.trim().slice(0, 40)}“ ist keine Angabe (Eigenschaft: Wert).`,
        );
        continue;
      }
      const prop = part.slice(0, colon).trim().toLowerCase();
      const value = part
        .slice(colon + 1)
        .trim()
        .replace(/\s+/g, " ");
      if (checkDeclaration(prop, value, errors, where)) declarations.push([prop, value]);
    }
    if (selectors.length > 0 && declarations.length > 0) rules.push({ selectors, declarations });
    i = close + 1;
  }
  return { rules, seen: index - offset };
}

const serialize = (rules: Rule[], scope: string) =>
  rules
    .map(
      (r) =>
        `${r.selectors.map((s) => (scope ? `${scope} ${s}` : s)).join(",")}{${r.declarations
          .map(([p, v]) => `${p}:${v}`)
          .join(";")}}`,
    )
    .join("");

/**
 * Zusatz-CSS prüfen und neu schreiben. Mit `scope` (z. B. „.shop“) für die Auslieferung; ohne
 * für die Ablage. Fehler mit Nummer der Regel und Grund, deutsch.
 */
export function sanitizeCustomCss(
  input: string,
  options: { scope?: string } = {},
): CustomCssResult {
  if (input.length > CUSTOM_CSS_MAX) {
    return { ok: false, errors: [`Höchstens ${CUSTOM_CSS_MAX / 1000} KB Zusatz-CSS.`] };
  }
  const errors: string[] = [];
  if (/<|\\/.test(input)) errors.push("Die Zeichen < und \\ sind im Zusatz-CSS nicht erlaubt.");
  const source = input.replace(/\/\*[\s\S]*?\*\//g, " ");
  if (source.includes("/*")) errors.push("Ein Kommentar ist nicht geschlossen.");
  const scope = options.scope ?? "";
  const out: string[] = [];
  let i = 0;
  let count = 0;
  while (i < source.length && errors.length < 20) {
    while (i < source.length && /\s/.test(source[i]!)) i++;
    if (i >= source.length) break;
    if (source[i] === "@") {
      const open = source.indexOf("{", i);
      const prelude = open < 0 ? source.slice(i) : source.slice(i, open).trim();
      const media = MEDIA_RE.exec(prelude);
      if (!media || open < 0) {
        errors.push(
          `„${prelude.slice(0, 40)}“ – erlaubt ist nur @media (min-width: …px) bzw. (max-width: …px).`,
        );
        break;
      }
      // Inhalt bis zur passenden schließenden Klammer
      let depth = 1;
      let j = open + 1;
      while (j < source.length && depth > 0) {
        if (source[j] === "{") depth++;
        else if (source[j] === "}") depth--;
        j++;
      }
      if (depth !== 0) {
        errors.push("@media: „}“ fehlt.");
        break;
      }
      const { rules: inner, seen } = parseRules(source.slice(open + 1, j - 1), errors, count);
      count += seen;
      const condition = media[1]!.replace(/\s+/g, " ").toLowerCase();
      if (inner.length > 0) out.push(`@media ${condition}{${serialize(inner, scope)}}`);
      i = j;
      continue;
    }
    // Eine Regel auf oberster Ebene
    const close = source.indexOf("}", i);
    const chunk = close < 0 ? source.slice(i) : source.slice(i, close + 1);
    const { rules, seen } = parseRules(chunk, errors, count);
    count += seen;
    out.push(serialize(rules, scope));
    if (close < 0) break;
    i = close + 1;
  }
  if (errors.length > 0) return { ok: false, errors: errors.slice(0, 20) };
  return { ok: true, css: out.join("") };
}
