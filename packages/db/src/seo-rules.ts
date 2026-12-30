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
  /** GEO: höchstens so viele Fragen je Seite, Länge von Frage und Antwort */
  faqItems: 10,
  faqQuestionChars: 200,
  faqAnswerChars: 1200,
  /** GEO-Prüfung: mindestens 3 Fragen; Antworten 60–800 Zeichen (kurz, aber vollständig) */
  faqMin: 3,
  faqAnswerMinChars: 60,
  faqAnswerMaxChars: 800,
  /** Eigener Titel bzw. Beschreibung: so viele Zeichen höchstens speichern */
  titleChars: 120,
  keywordChars: 80,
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

/** GEO: eine häufige Frage mit Antwort (reiner Text, Absätze mit Leerzeile) */
export interface SeoFaqItem {
  q: string;
  a: string;
}

/** Fragen aus der Datenbank oder einer Eingabe aufräumen: leere weg, Längen und Anzahl begrenzt */
export function cleanFaq(raw: unknown): SeoFaqItem[] {
  if (!Array.isArray(raw)) return [];
  const out: SeoFaqItem[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const { q, a } = item as Record<string, unknown>;
    const question = typeof q === "string" ? q.replace(/\s+/g, " ").trim() : "";
    const answer = typeof a === "string" ? a.trim() : "";
    if (!question || !answer) continue;
    out.push({
      q: question.slice(0, SEO_LIMITS.faqQuestionChars),
      a: answer.slice(0, SEO_LIMITS.faqAnswerChars),
    });
    if (out.length >= SEO_LIMITS.faqItems) break;
  }
  return out;
}

/** Kleinschreibung, Bindestriche und Satzzeichen als Leerzeichen – „Mähroboter-Akku“ = „mähroboter akku“ */
function normalize(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

/**
 * Steht das Hauptkeyword im Text? Als Ganzes oder mit allen Wörtern (Reihenfolge egal) –
 * „akku mähroboter“ zählt in „Mähroboter-Akku tauschen“.
 */
export function keywordIn(text: string, keyword: string): boolean {
  const k = normalize(keyword);
  if (!k) return true;
  const t = normalize(text);
  if (t.includes(k)) return true;
  return k.split(" ").every((word) => t.includes(word));
}

/** Adresse: Umlaute wie im Slug (ä → ae, ß → ss) */
export function keywordInUrl(path: string, keyword: string): boolean {
  const slug = (text: string) =>
    text
      .toLowerCase()
      .replace(/ä/g, "ae")
      .replace(/ö/g, "oe")
      .replace(/ü/g, "ue")
      .replace(/ß/g, "ss");
  return keywordIn(slug(decodeURIComponent(path)), slug(keyword));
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
  /** Hauptkeyword der Seite; leer = keins gesetzt */
  seoKeyword: string;
  /** GEO: häufige Fragen der Seite */
  faq: SeoFaqItem[];
  /** Sichtbarer Text der Seite (ohne Markdown/HTML), für „Hauptkeyword im Text“; null = nicht prüfen */
  text: string | null;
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
  keywordMissing: {
    code: "K01",
    level: "notice",
    title: "Kein Hauptkeyword",
    hint: "Lege fest, für welchen Suchbegriff die Seite gefunden werden soll – dann prüft der Shop, ob er an den richtigen Stellen steht.",
  },
  keywordNotInTitle: {
    code: "K02",
    level: "warning",
    title: "Hauptkeyword nicht im Titel",
    hint: "Der Titel ist das stärkste Signal – das Hauptkeyword gehört hinein, am besten nach vorne.",
  },
  keywordNotInDescription: {
    code: "K03",
    level: "warning",
    title: "Hauptkeyword nicht in der Meta-Beschreibung",
    hint: "Google hebt Suchbegriffe in der Beschreibung fett hervor – das fällt auf.",
  },
  keywordNotInH1: {
    code: "K04",
    level: "notice",
    title: "Hauptkeyword nicht in der Überschrift (H1)",
    hint: "Die Überschrift sagt Besuchern und Google, worum es geht.",
  },
  keywordNotInUrl: {
    code: "K05",
    level: "notice",
    title: "Hauptkeyword nicht in der Adresse",
    hint: "Ein Suchbegriff in der Adresse hilft ein wenig – ändere sie nur mit Weiterleitung.",
  },
  keywordNotInText: {
    code: "K06",
    level: "notice",
    title: "Hauptkeyword nicht im Text",
    hint: "Der Suchbegriff sollte im sichtbaren Text vorkommen, nicht nur in Titel und Beschreibung.",
  },
  keywordDuplicate: {
    code: "K07",
    level: "warning",
    title: "Hauptkeyword mehrfach vergeben",
    hint: "Mehrere Seiten mit demselben Hauptkeyword machen sich in Google gegenseitig Konkurrenz.",
  },
  faqMissing: {
    code: "G01",
    level: "notice",
    title: "Keine häufigen Fragen (FAQ)",
    hint: "KI-Suchmaschinen wie ChatGPT, Perplexity und Googles KI-Übersicht zitieren gern kurze Antworten auf echte Fragen – trage die Fragen ein, die Kunden zu dieser Seite stellen.",
  },
  faqFew: {
    code: "G02",
    level: "notice",
    title: "Weniger als 3 Fragen",
    hint: "Drei bis acht Fragen decken die wichtigsten Kaufzweifel ab.",
  },
  faqAnswerShort: {
    code: "G03",
    level: "warning",
    title: "FAQ-Antwort zu kurz",
    hint: "Unter 60 Zeichen – eine Antwort sollte die Frage in einem, zwei Sätzen vollständig beantworten.",
  },
  faqAnswerLong: {
    code: "G04",
    level: "notice",
    title: "FAQ-Antwort sehr lang",
    hint: "Über 800 Zeichen – KI-Systeme zitieren eher kurze, klare Antworten. Das Wichtigste in den ersten Satz.",
  },
  faqNoQuestion: {
    code: "G05",
    level: "notice",
    title: "Frage ohne Fragezeichen",
    hint: "Formuliere so, wie Kunden fragen – als Frage mit „?“.",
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
  const keywords = new Map<string, string[]>();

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

    // GEO: häufige Fragen
    if (entry.faq.length === 0) add("faqMissing");
    else {
      if (entry.faq.length < SEO_LIMITS.faqMin) add("faqFew", `${entry.faq.length} Fragen`);
      const short = entry.faq.filter((f) => f.a.length < SEO_LIMITS.faqAnswerMinChars).length;
      if (short > 0) add("faqAnswerShort", `${short} ${short === 1 ? "Antwort" : "Antworten"}`);
      const long = entry.faq.filter((f) => f.a.length > SEO_LIMITS.faqAnswerMaxChars).length;
      if (long > 0) add("faqAnswerLong", `${long} ${long === 1 ? "Antwort" : "Antworten"}`);
      const noMark = entry.faq.filter((f) => !f.q.trim().endsWith("?")).length;
      if (noMark > 0) add("faqNoQuestion", `${noMark} ${noMark === 1 ? "Frage" : "Fragen"}`);
    }

    const keyword = entry.seoKeyword.trim();
    if (!keyword) add("keywordMissing");
    else {
      if (title && !keywordIn(title, keyword)) add("keywordNotInTitle", keyword);
      if (description.text && !keywordIn(description.text, keyword))
        add("keywordNotInDescription", keyword);
      if (entry.kind !== "home" && !keywordIn(entry.name, keyword)) add("keywordNotInH1", keyword);
      if (entry.kind !== "home" && !keywordInUrl(entry.path, keyword))
        add("keywordNotInUrl", keyword);
      if (entry.text !== null && !keywordIn(entry.text, keyword)) add("keywordNotInText", keyword);
      const k = normalize(keyword);
      keywords.set(k, [...(keywords.get(k) ?? []), key]);
    }
  }

  for (const [map, check] of [
    [titles, "titleDuplicate"],
    [descriptions, "descriptionDuplicate"],
    [keywords, "keywordDuplicate"],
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

/*
 * Bestätigungs-Tags (Inhaberschaft der Domain): Google Search Console, Meta (Facebook),
 * Bing Webmaster Tools und Pinterest geben je Konto einen Code aus, den der Shop als
 * <meta name="…" content="Code"> in jede Seite schreibt. Händler tragen nur den Code ein – oder
 * fügen den ganzen Tag ein, den die Plattform anzeigt; der Code wird herausgelöst.
 */
export const SITE_VERIFICATIONS = [
  { key: "google", label: "Google Search Console", meta: "google-site-verification" },
  { key: "meta", label: "Meta (Facebook, Instagram)", meta: "facebook-domain-verification" },
  { key: "bing", label: "Bing Webmaster Tools", meta: "msvalidate.01" },
  { key: "pinterest", label: "Pinterest", meta: "p:domain_verify" },
] as const;
export type SiteVerificationKey = (typeof SITE_VERIFICATIONS)[number]["key"];
export type SiteVerification = Partial<Record<SiteVerificationKey, string>>;

const VERIFICATION_CODE = /^[A-Za-z0-9_-]{6,100}$/;

/**
 * Eingabe → Code. Leer → "". Ganzer Tag → dessen content, aber nur, wenn der Name zur Plattform
 * passt. null = ungültig (falscher Tag oder Zeichen außer Buchstaben, Ziffern, - und _).
 */
export function parseVerificationCode(key: SiteVerificationKey, input: string): string | null {
  const raw = input.trim();
  if (!raw) return "";
  let code = raw;
  if (raw.startsWith("<")) {
    const name = /\bname\s*=\s*["']([^"']+)["']/i.exec(raw)?.[1];
    const content = /\bcontent\s*=\s*["']([^"']*)["']/i.exec(raw)?.[1];
    const meta = SITE_VERIFICATIONS.find((v) => v.key === key)!.meta;
    if (!name || name.toLowerCase() !== meta.toLowerCase() || content === undefined) return null;
    code = content.trim();
  }
  return VERIFICATION_CODE.test(code) ? code : null;
}

/** Gespeicherten Wert robust lesen: nur bekannte Plattformen mit gültigem Code */
export function cleanSiteVerification(raw: unknown): SiteVerification {
  const out: SiteVerification = {};
  if (!raw || typeof raw !== "object") return out;
  for (const { key } of SITE_VERIFICATIONS) {
    const value = (raw as Record<string, unknown>)[key];
    if (typeof value === "string" && VERIFICATION_CODE.test(value)) out[key] = value;
  }
  return out;
}

/** Für generateMetadata: Google über `verification.google`, die übrigen über `other` */
export function verificationMetadata(raw: unknown): {
  google?: string;
  other?: Record<string, string>;
} {
  const v = cleanSiteVerification(raw);
  const other: Record<string, string> = {};
  for (const { key, meta } of SITE_VERIFICATIONS) {
    if (key !== "google" && v[key]) other[meta] = v[key];
  }
  return {
    ...(v.google ? { google: v.google } : {}),
    ...(Object.keys(other).length > 0 ? { other } : {}),
  };
}
