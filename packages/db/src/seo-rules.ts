/*
 * SEO-Bereich: Onpage-Prüfung der Shop-Seiten aus den Daten – ohne Crawler. Die Prüfungen und
 * Grenzen folgen dem Katalog von wanalyse (docs/seo-checks.md dort, Kennungen in `code`). Rein, ohne
 * Datenbank: Admin und Shop nutzen dieselben Regeln für Titel und Beschreibung.
 */

export type SeoKind = "home" | "category" | "product" | "page" | "post";

export const SEO_KIND_LABELS: Record<SeoKind, string> = {
  home: "Startseite",
  category: "Kategorie",
  product: "Artikel",
  page: "Seite",
  post: "Beitrag",
};

/** Adresse im Admin: /seo/<art>/<id> */
export const SEO_KIND_SLUGS: Record<SeoKind, string> = {
  home: "startseite",
  category: "kategorie",
  product: "artikel",
  page: "seite",
  post: "beitrag",
};

export const SEO_LIMITS = {
  /** Eigener Titel bzw. Beschreibung: so viele Zeichen höchstens speichern */
  titleChars: 120,
  descriptionChars: 320,
  /** wanalyse T05: kürzer als 20 Zeichen, breiter als 580 px (Google, 20 px Arial) */
  titleMinChars: 20,
  titleMaxPx: 580,
  /** wanalyse T08: kürzer als 70 Zeichen, breiter als 1000 px (Google, 14 px Arial) */
  descriptionMinChars: 70,
  descriptionMaxPx: 1000,
  /** wanalyse T36: H1 länger als 70 Zeichen */
  h1Chars: 70,
  /** wanalyse T27: Adresse länger als 115 Zeichen */
  urlChars: 115,
  /** wanalyse I04: wenig Text – Artikel unter 100, Seiten unter 250 Wörtern */
  productWords: 100,
  pageWords: 250,
  /** wanalyse I14: Alt-Text länger als 125 Zeichen */
  altChars: 125,
} as const;

/*
 * Breite in Pixeln, wie Google sie ungefähr zeichnet (Arial). Breiten je 1000 Einheiten der
 * Schriftgröße; was nicht in der Tabelle steht, zählt wie ein Kleinbuchstabe.
 */
const NARROW = new Set([..."il.,:;'|!¡ı"]);
const SLIM = new Set([...'fjtrI()[]/-"` ']);
const WIDE = new Set([..."mwMW@%"]);
const CAPS = /[A-ZÄÖÜ]/;
const DIGIT = /[0-9]/;

function charUnits(c: string): number {
  if (NARROW.has(c)) return 230;
  if (SLIM.has(c)) return 300;
  if (WIDE.has(c)) return 850;
  if (CAPS.test(c)) return 680;
  if (DIGIT.test(c)) return 556;
  return 530;
}

/** Ungefähre Breite in Pixeln bei der Schriftgröße `size` */
export function textWidthPx(text: string, size: number): number {
  let units = 0;
  for (const c of text) units += charUnits(c);
  return Math.round((units * size) / 1000);
}

export const titleWidthPx = (text: string) => textWidthPx(text, 20);
export const descriptionWidthPx = (text: string) => textWidthPx(text, 14);

/** Wörter in Text, Markdown oder HTML */
export function countWords(text: string): number {
  const plain = text
    .replace(/<[^>]+>/g, " ")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
    .replace(/[#*_>`~|[\]()-]/g, " ")
    .trim();
  return plain ? plain.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length : 0;
}

/** Kurzfassung eines Textes für die Meta-Beschreibung (wie der Shop sie automatisch bildet) */
export function autoDescription(text: string): string {
  const plain = text
    .replace(/<[^>]+>/g, " ")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
    .replace(/[#*_>`]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  return plain.length > 160 ? `${plain.slice(0, 157)}…` : plain;
}

/** Seitentitel im Shop: eigener Titel so, wie er ist; sonst „Name · Shop“, Startseite = Shop */
export function effectiveTitle(
  entry: Pick<SeoEntry, "kind" | "name" | "seoTitle">,
  shopName: string,
): string {
  const own = entry.seoTitle.trim();
  if (own) return own;
  return entry.kind === "home" ? shopName : `${entry.name} · ${shopName}`;
}

/** Meta-Beschreibung im Shop: eigene, sonst automatisch, sonst die der Startseite (geerbt) */
export function effectiveDescription(
  entry: Pick<SeoEntry, "seoDescription" | "autoDescription">,
  home: string,
): { text: string; source: "own" | "auto" | "home" | "none" } {
  const own = entry.seoDescription.trim();
  if (own) return { text: own, source: "own" };
  if (entry.autoDescription.trim()) return { text: entry.autoDescription.trim(), source: "auto" };
  if (home.trim()) return { text: home.trim(), source: "home" };
  return { text: "", source: "none" };
}

export interface SeoEntry {
  kind: SeoKind;
  id: string;
  /** Name bzw. Überschrift (H1) der Seite */
  name: string;
  /** Adresse im Shop, z. B. /produkt/salz */
  path: string;
  seoTitle: string;
  seoDescription: string;
  /** Was der Shop ohne eigene Beschreibung zeigt (z. B. Anfang der Artikelbeschreibung) */
  autoDescription: string;
  /** Wörter im Text; null = nicht prüfen (Kategorie, Startseite, Landingpage aus Abschnitten) */
  words: number | null;
  /** Bilder ohne eigenen Alt-Text bzw. mit zu langem */
  imagesWithoutAlt: number;
  longAlts: number;
  /** Nicht in Suchmaschinen, mit Grund (z. B. nur für Mitglieder); null = aufgenommen */
  noindex: string | null;
}

export type SeoLevel = "error" | "warning" | "notice";

export interface SeoCheck {
  /** Kennung im wanalyse-Katalog */
  code: string;
  level: SeoLevel;
  title: string;
  /** Warum es zählt und was zu tun ist */
  hint: string;
}

export const SEO_CHECKS = {
  titleMissing: {
    code: "T04",
    level: "error",
    title: "Titel fehlt",
    hint: "Ohne Titel zeigt Google irgendeinen Text der Seite.",
  },
  titleLong: {
    code: "T05",
    level: "warning",
    title: "Titel zu lang",
    hint: "Breiter als ca. 580 px – Google schneidet ihn ab. Wichtiges nach vorne.",
  },
  titleShort: {
    code: "T05",
    level: "warning",
    title: "Titel zu kurz",
    hint: "Unter 20 Zeichen verschenkt Platz für Suchbegriffe.",
  },
  titleDuplicate: {
    code: "T06",
    level: "warning",
    title: "Titel doppelt",
    hint: "Mehrere Seiten mit gleichem Titel konkurrieren in Google miteinander.",
  },
  titleIsH1: {
    code: "I05",
    level: "notice",
    title: "Titel gleich Überschrift",
    hint: "Der Titel darf ruhig mehr sagen als die Überschrift, z. B. Nutzen oder Marke.",
  },
  descriptionMissing: {
    code: "T07",
    level: "error",
    title: "Meta-Beschreibung fehlt",
    hint: "Ohne Beschreibung wählt Google selbst einen Ausschnitt.",
  },
  descriptionInherited: {
    code: "T07",
    level: "warning",
    title: "Meta-Beschreibung von der Startseite",
    hint: "Die Seite hat keine eigene Beschreibung und zeigt die der Startseite.",
  },
  descriptionLong: {
    code: "T08",
    level: "warning",
    title: "Meta-Beschreibung zu lang",
    hint: "Breiter als ca. 1000 px – Google schneidet sie ab.",
  },
  descriptionShort: {
    code: "T08",
    level: "warning",
    title: "Meta-Beschreibung zu kurz",
    hint: "Unter 70 Zeichen – ein Satz mehr überzeugt mehr Klicks.",
  },
  descriptionDuplicate: {
    code: "T09",
    level: "warning",
    title: "Meta-Beschreibung doppelt",
    hint: "Gleiche Beschreibungen machen Seiten in Google austauschbar.",
  },
  h1Long: {
    code: "T36",
    level: "notice",
    title: "Überschrift (H1) zu lang",
    hint: "Über 70 Zeichen – kürzere Überschriften lesen sich besser.",
  },
  thinContent: {
    code: "I04",
    level: "warning",
    title: "Wenig Text",
    hint: "Artikel unter 100, Seiten unter 250 Wörtern – Google versteht wenig Text schlechter.",
  },
  imageAlt: {
    code: "I06",
    level: "notice",
    title: "Bilder ohne Alt-Text",
    hint: "Der Shop setzt dann den Artikelnamen ein; ein eigener Alt-Text beschreibt das Bild.",
  },
  altLong: {
    code: "I14",
    level: "notice",
    title: "Alt-Text zu lang",
    hint: "Über 125 Zeichen lesen Screenreader nicht mehr vollständig vor.",
  },
  urlLong: {
    code: "T27",
    level: "notice",
    title: "Adresse zu lang",
    hint: "Über 115 Zeichen – kurze Adressen merkt man sich und teilt man eher.",
  },
  urlChars: {
    code: "T28",
    level: "warning",
    title: "Großbuchstaben oder Unterstrich in der Adresse",
    hint: "Adressen besser klein und mit Bindestrich.",
  },
  noindex: {
    code: "T14",
    level: "notice",
    title: "Nicht in Suchmaschinen",
    hint: "Diese Seiten sperrt der Shop absichtlich für Google.",
  },
} as const satisfies Record<string, SeoCheck>;

export type SeoCheckKey = keyof typeof SEO_CHECKS;

export interface SeoFinding {
  check: SeoCheckKey;
  /** `${kind}:${id}` */
  entry: string;
  /** Kurz, was genau auffällt, z. B. „612 px“ */
  detail: string;
}

export const entryKey = (e: Pick<SeoEntry, "kind" | "id">) => `${e.kind}:${e.id}`;

/** Prüft alle Seiten; Seiten ohne Suchmaschinen bekommen nur den Hinweis darauf */
export function checkSeo(entries: SeoEntry[], shopName: string): SeoFinding[] {
  const home = entries.find((e) => e.kind === "home");
  const homeDescription = home ? effectiveDescription(home, "").text : "";
  const findings: SeoFinding[] = [];
  const titles = new Map<string, string[]>();
  const descriptions = new Map<string, string[]>();

  for (const entry of entries) {
    const key = entryKey(entry);
    const add = (check: SeoCheckKey, detail = "") => findings.push({ check, entry: key, detail });
    if (entry.noindex) {
      add("noindex", entry.noindex);
      continue;
    }

    const title = effectiveTitle(entry, shopName).trim();
    if (!title) add("titleMissing");
    else {
      const px = titleWidthPx(title);
      if (px > SEO_LIMITS.titleMaxPx) add("titleLong", `ca. ${px} px`);
      else if (title.length < SEO_LIMITS.titleMinChars)
        add("titleShort", `${title.length} Zeichen`);
      const list = titles.get(title.toLowerCase()) ?? [];
      titles.set(title.toLowerCase(), [...list, key]);
    }
    if (entry.seoTitle.trim() && entry.seoTitle.trim().toLowerCase() === entry.name.toLowerCase())
      add("titleIsH1");

    const description = effectiveDescription(entry, entry.kind === "home" ? "" : homeDescription);
    if (description.source === "none") add("descriptionMissing");
    else if (description.source === "home") add("descriptionInherited");
    else {
      const px = descriptionWidthPx(description.text);
      if (px > SEO_LIMITS.descriptionMaxPx) add("descriptionLong", `ca. ${px} px`);
      else if (description.text.length < SEO_LIMITS.descriptionMinChars)
        add("descriptionShort", `${description.text.length} Zeichen`);
      const normalized = description.text.toLowerCase();
      descriptions.set(normalized, [...(descriptions.get(normalized) ?? []), key]);
    }

    if (entry.kind !== "home" && entry.name.length > SEO_LIMITS.h1Chars)
      add("h1Long", `${entry.name.length} Zeichen`);
    if (entry.words !== null) {
      const min = entry.kind === "product" ? SEO_LIMITS.productWords : SEO_LIMITS.pageWords;
      if (entry.words < min) add("thinContent", `${entry.words} Wörter`);
    }
    if (entry.imagesWithoutAlt > 0)
      add(
        "imageAlt",
        `${entry.imagesWithoutAlt} ${entry.imagesWithoutAlt === 1 ? "Bild" : "Bilder"}`,
      );
    if (entry.longAlts > 0)
      add("altLong", `${entry.longAlts} ${entry.longAlts === 1 ? "Bild" : "Bilder"}`);
    if (entry.path.length > SEO_LIMITS.urlChars) add("urlLong", `${entry.path.length} Zeichen`);
    if (/[A-Z_]/.test(entry.path)) add("urlChars", entry.path);
  }

  for (const [map, check] of [
    [titles, "titleDuplicate"],
    [descriptions, "descriptionDuplicate"],
  ] as const)
    for (const keys of map.values())
      if (keys.length > 1)
        for (const key of keys)
          findings.push({ check, entry: key, detail: `${keys.length} Seiten` });

  return findings;
}

const LEVEL_ORDER: Record<SeoLevel, number> = { error: 0, warning: 1, notice: 2 };

/** Befunde je Prüfung, wichtigste zuerst */
export function groupFindings(findings: SeoFinding[]): [SeoCheckKey, SeoFinding[]][] {
  const groups = new Map<SeoCheckKey, SeoFinding[]>();
  for (const f of findings) groups.set(f.check, [...(groups.get(f.check) ?? []), f]);
  return [...groups.entries()].sort(
    ([a], [b]) => LEVEL_ORDER[SEO_CHECKS[a].level] - LEVEL_ORDER[SEO_CHECKS[b].level],
  );
}
