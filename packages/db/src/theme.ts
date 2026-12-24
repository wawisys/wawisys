/*
 * Shop-Theme: Einstellungen statt Theme-Code. Händler (und ab Phase G Claude, nur im Entwurf)
 * wählen aus einer geprüften Auswahl – Farben, Schriftpaar, Layouts, Abschnitte, Ecken, Abstände,
 * Banner und Texte. Das Template bleibt eines (KONZEPT.md, „Shop-Template“; ENTSCHEIDUNGEN.md,
 * Punkt 37). Ohne Abhängigkeiten, läuft im Admin-Formular (Browser), in Server-Aktionen und in
 * der Storefront.
 */
import { legacyHome } from "./sections/legacy.js";
import { resolveTemplate, templateImages, type SectionInstance } from "./sections/template.js";
import { sanitizeCustomCss } from "./theme-css.js";
import { THEME_LIMITS } from "./theme-limits.js";

/** Schriftpaare: Überschrift + Text. Die Storefront lädt alle per next/font, der Browser nur die genutzten. */
export const FONT_PAIRS = {
  modern: { label: "Modern", heading: "Bricolage Grotesque", body: "Geist" },
  klassisch: { label: "Klassisch", heading: "Fraunces", body: "Inter" },
  schlicht: { label: "Schlicht", heading: "Geist", body: "Geist" },
  elegant: { label: "Elegant", heading: "Playfair Display", body: "Inter" },
  freundlich: { label: "Freundlich", heading: "Nunito", body: "Nunito" },
  technisch: { label: "Technisch", heading: "Space Grotesk", body: "Geist" },
} as const;

export type FontPair = keyof typeof FONT_PAIRS;

/** Aufbau der Startseite (Phase G); die Storefront rendert die Varianten ab Sprint G2 */
export const HOME_LAYOUTS = {
  buehne: { label: "Bühne", description: "Großes Banner, darunter Kategorien und Neuheiten" },
  raster: {
    label: "Raster",
    description: "Kompaktes Banner, Kategorien und Artikel dicht im Raster",
  },
  ruhig: { label: "Ruhig", description: "Textbetont mit viel Weißraum, Bilder zurückhaltend" },
} as const;
export type HomeLayout = keyof typeof HOME_LAYOUTS;

export const PRODUCT_LAYOUTS = {
  seite: { label: "Bild neben Text", description: "Bilder links, Preis und Kauf rechts" },
  galerie: {
    label: "Galerie oben",
    description: "Große Bilder über die volle Breite, Text darunter",
  },
} as const;
export type ProductLayout = keyof typeof PRODUCT_LAYOUTS;

/** Schwebendes Bewertungs-Siegel (R5): Durchschnitt aller Bewertungen am Rand jeder Seite */
export const REVIEW_BADGES = {
  aus: { label: "Aus", description: "Kein Siegel" },
  links: { label: "Unten links", description: "Sterne und Durchschnitt am linken Rand" },
  rechts: { label: "Unten rechts", description: "Sterne und Durchschnitt am rechten Rand" },
} as const;
export type ReviewBadge = keyof typeof REVIEW_BADGES;

/** Abschnitte der Startseite – jeder genau einmal, Reihenfolge und Sichtbarkeit wählbar */
export const SECTIONS = {
  hero: "Banner",
  usps: "Vorteile-Leiste",
  categories: "Kategorien",
  latest: "Neuheiten",
  text: "Textblock",
} as const;
export type SectionId = keyof typeof SECTIONS;

/** Ecken: Karten/Bilder, Eingabefelder, Knöpfe (Pille bei Weich und Rund) */
export const RADII = {
  eckig: { label: "Eckig", card: "0.375rem", control: "0.25rem", button: "0.375rem" },
  weich: { label: "Weich", card: "1rem", control: "0.625rem", button: "9999px" },
  rund: { label: "Rund", card: "1.5rem", control: "1rem", button: "9999px" },
} as const;
export type Radius = keyof typeof RADII;

export const SPACINGS = {
  kompakt: { label: "Kompakt", scale: 0.75 },
  normal: { label: "Normal", scale: 1 },
  luftig: { label: "Luftig", scale: 1.35 },
} as const;
export type Spacing = keyof typeof SPACINGS;

/**
 * Theme v3 (Sprint G4, ENTSCHEIDUNGEN.md, Punkt 43): einzelne Schriften für Überschrift und Text.
 * Die Storefront liefert alle selbst aus (next/font); die CSS-Variable steht in apps/storefront.
 */
export const FONTS = {
  "Bricolage Grotesque": { kind: "Grotesk" },
  Geist: { kind: "Grotesk" },
  Inter: { kind: "Grotesk" },
  "Space Grotesk": { kind: "Grotesk" },
  "DM Sans": { kind: "Grotesk" },
  Manrope: { kind: "Grotesk" },
  "Work Sans": { kind: "Grotesk" },
  Outfit: { kind: "Grotesk" },
  Archivo: { kind: "Grotesk" },
  Sora: { kind: "Grotesk" },
  Syne: { kind: "Display" },
  "Josefin Sans": { kind: "Display" },
  Nunito: { kind: "Rund" },
  Fraunces: { kind: "Serif" },
  "Playfair Display": { kind: "Serif" },
  Lora: { kind: "Serif" },
  "EB Garamond": { kind: "Serif" },
  "Source Serif 4": { kind: "Serif" },
} as const;
export type FontName = keyof typeof FONTS;
/** Eigene, hochgeladene Schrift (WOFF2) statt einer aus der Auswahl */
export const CUSTOM_FONT = "eigene" as const;
export type FontChoice = FontName | typeof CUSTOM_FONT;

export const TYPE_SCALES = {
  klein: { label: "Klein", scale: 0.9375 },
  normal: { label: "Normal", scale: 1 },
  gross: { label: "Groß", scale: 1.0625 },
} as const;
export const HEADING_WEIGHTS = {
  normal: { label: "Normal", weight: 400 },
  mittel: { label: "Mittel", weight: 500 },
  halbfett: { label: "Halbfett", weight: 600 },
  fett: { label: "Fett", weight: 700 },
  extrafett: { label: "Extrafett", weight: 800 },
} as const;
export const TRACKINGS = {
  eng: { label: "Eng", em: "-0.03em" },
  normal: { label: "Normal", em: "-0.01em" },
  weit: { label: "Weit", em: "0.06em" },
} as const;
export const BUTTON_STYLES = {
  gefuellt: { label: "Gefüllt" },
  kontur: { label: "Kontur" },
  text: { label: "Nur Text" },
} as const;
export const CARD_SHADOWS = {
  keiner: { label: "Kein Schatten", css: "none" },
  leicht: { label: "Leicht", css: "0 1px 3px rgb(0 0 0 / 0.08), 0 1px 2px rgb(0 0 0 / 0.04)" },
  stark: { label: "Deutlich", css: "0 10px 30px -12px rgb(0 0 0 / 0.25)" },
} as const;
export const TILE_ASPECTS = {
  hochkant: { label: "Hochkant (4:5)", ratio: "4 / 5" },
  quadrat: { label: "Quadratisch", ratio: "1 / 1" },
  quer: { label: "Quer (4:3)", ratio: "4 / 3" },
} as const;
export const HERO_HEIGHTS = {
  klein: { label: "Niedrig" },
  mittel: { label: "Mittel" },
  gross: { label: "Hoch" },
} as const;

/** Farben, die das Theme v3 zusätzlich setzt; null = Standard des Templates */
export const ADVANCED_COLORS = {
  background: "Hintergrund",
  card: "Karten und Flächen",
  text: "Text",
  muted: "Nebentext",
  border: "Linien",
  header: "Kopfzeile",
  footer: "Fußzeile",
} as const;
export type AdvancedColor = keyof typeof ADVANCED_COLORS;

/**
 * Erweiterte Gestaltung (Theme v3) – nur in den Tarifen Shop und Team. Alles hat einen neutralen
 * Wert, der genau das heutige Template ergibt; gespeichert bleibt es auch nach einem Downgrade.
 */
export interface AdvancedTheme {
  colors: Record<AdvancedColor, string | null>;
  /** null = aus dem Schriftpaar */
  headingFont: FontChoice | null;
  bodyFont: FontChoice | null;
  /** Hochgeladene Schrift (WOFF2) im Speicher */
  customFont: { name: string; path: string } | null;
  typeScale: keyof typeof TYPE_SCALES;
  headingWeight: keyof typeof HEADING_WEIGHTS;
  headingTracking: keyof typeof TRACKINGS;
  headingUppercase: boolean;
  button: { style: keyof typeof BUTTON_STYLES; shadow: boolean; uppercase: boolean };
  card: { border: boolean; shadow: keyof typeof CARD_SHADOWS };
  tileAspect: keyof typeof TILE_ASPECTS;
  header: { logo: "links" | "mitte"; transparent: boolean };
  /** overlay: Abdunklung des Bildes in % (0–70); null = Verlauf wie im Template */
  hero: { height: keyof typeof HERO_HEIGHTS; overlay: number | null; align: "links" | "mitte" };
  /** Abstände stufenlos (0,75–1,5); null = Stufe aus „spacing“ */
  spacingScale: number | null;
  /** Zusatz-CSS (Sprint G6), geprüft und kanonisch – siehe theme-css.ts; "" = keins */
  customCss: string;
}

export const DEFAULT_ADVANCED: AdvancedTheme = {
  colors: {
    background: null,
    card: null,
    text: null,
    muted: null,
    border: null,
    header: null,
    footer: null,
  },
  headingFont: null,
  bodyFont: null,
  customFont: null,
  typeScale: "normal",
  headingWeight: "halbfett",
  headingTracking: "normal",
  headingUppercase: false,
  button: { style: "gefuellt", shadow: false, uppercase: false },
  card: { border: false, shadow: "keiner" },
  tileAspect: "hochkant",
  header: { logo: "links", transparent: false },
  hero: { height: "mittel", overlay: null, align: "links" },
  spacingScale: null,
  customCss: "",
};

export const SPACING_SCALE = { min: 0.75, max: 1.5 } as const;
export const HERO_OVERLAY_MAX = 70;

export interface ShopTheme {
  /** Hauptfarbe für Knöpfe, Links, Preise (#rrggbb) */
  brandColor: string;
  /** Flächenfarbe für Banner-Hintergrund und Vorteile-Leiste (#rrggbb) */
  surfaceColor: string;
  fontPair: FontPair;
  homeLayout: HomeLayout;
  productLayout: ProductLayout;
  /** Schwebendes Bewertungs-Siegel (R5); erscheint nur mit eingeschalteten Bewertungen */
  reviewBadge: ReviewBadge;
  /** Alle Abschnitte in Anzeigereihenfolge */
  sections: { id: SectionId; visible: boolean }[];
  radius: Radius;
  spacing: Spacing;
  heroTitle: string;
  heroText: string;
  heroCta: string;
  /** Banner-Bild im Speicher (packages/media), null = nur Farbfläche */
  heroImage: { basePath: string; widths: number[]; width: number; height: number } | null;
  /** Bis zu drei kurze Vorteile („Versand in 1–2 Tagen“) */
  usps: string[];
  /** Freier Textblock auf der Startseite (nur Text, kein HTML) */
  textBlock: { title: string; text: string };
  /** Theme v3, nur in Shop und Team (Sprint G4) */
  advanced: AdvancedTheme;
  /**
   * Vorlagen aus Abschnitten (Phase W). home null = aus den Feldern oben abgeleitet (Übergang,
   * homeSections); einmal gespeichert gilt nur noch die Vorlage.
   */
  templates: {
    home: SectionInstance[] | null;
    /** Landingpages (W3): Vorlage je Inhaltsseite (Schlüssel = ID der Seite) */
    pages: Record<string, SectionInstance[]>;
    /** Unter jeder Produktseite bzw. Kategorieseite (W3) */
    product: SectionInstance[];
    category: SectionInstance[];
    /** Gruppen auf allen Seiten: über der Kopfzeile, über der Fußzeile (W3) */
    header: SectionInstance[];
    footer: SectionInstance[];
  };
}

export const DEFAULT_SECTIONS: ShopTheme["sections"] = [
  { id: "hero", visible: true },
  { id: "usps", visible: true },
  { id: "categories", visible: true },
  { id: "latest", visible: true },
  { id: "text", visible: false },
];

export const DEFAULT_THEME: ShopTheme = {
  brandColor: "#1f7a55",
  surfaceColor: "#f3efe7",
  fontPair: "modern",
  homeLayout: "buehne",
  productLayout: "seite",
  reviewBadge: "aus",
  sections: DEFAULT_SECTIONS,
  radius: "weich",
  spacing: "normal",
  heroTitle: "",
  heroText: "",
  heroCta: "Jetzt entdecken",
  heroImage: null,
  usps: [],
  textBlock: { title: "", text: "" },
  advanced: DEFAULT_ADVANCED,
  templates: { home: null, pages: {}, product: [], category: [], header: [], footer: [] },
};

/** Grenzen der Texte: theme-limits.ts */
export { THEME_LIMITS };

const HEX = /^#[0-9a-f]{6}$/i;

const pick = <T extends string>(options: Record<T, unknown>, v: unknown, fallback: T): T =>
  typeof v === "string" && Object.hasOwn(options, v) ? (v as T) : fallback;

/** Abschnitte: bekannte in der gespeicherten Reihenfolge, fehlende hinten an (unsichtbar bei „text“) */
function resolveSections(raw: unknown): ShopTheme["sections"] {
  const seen = new Set<SectionId>();
  const result: ShopTheme["sections"] = [];
  for (const entry of Array.isArray(raw) ? raw : []) {
    const id = (entry as { id?: unknown })?.id;
    if (typeof id !== "string" || !Object.hasOwn(SECTIONS, id) || seen.has(id as SectionId))
      continue;
    seen.add(id as SectionId);
    result.push({
      id: id as SectionId,
      visible: (entry as { visible?: unknown }).visible !== false,
    });
  }
  for (const section of DEFAULT_SECTIONS) if (!seen.has(section.id)) result.push({ ...section });
  return result;
}

/** Gespeicherte Einstellungen (beliebiges JSON) → vollständiges, gültiges Theme. */
export function resolveTheme(raw: unknown): ShopTheme {
  const t = (raw && typeof raw === "object" ? raw : {}) as Partial<
    Record<keyof ShopTheme, unknown>
  >;
  const str = (v: unknown, fallback: string, max: number) =>
    typeof v === "string" ? v.slice(0, max) : fallback;
  const color = (v: unknown, fallback: string) =>
    typeof v === "string" && HEX.test(v) ? v.toLowerCase() : fallback;
  const image = t.heroImage as ShopTheme["heroImage"] | undefined;
  const text = (t.textBlock ?? {}) as { title?: unknown; text?: unknown };
  return {
    brandColor: color(t.brandColor, DEFAULT_THEME.brandColor),
    surfaceColor: color(t.surfaceColor, DEFAULT_THEME.surfaceColor),
    fontPair: pick(FONT_PAIRS, t.fontPair, DEFAULT_THEME.fontPair),
    homeLayout: pick(HOME_LAYOUTS, t.homeLayout, DEFAULT_THEME.homeLayout),
    productLayout: pick(PRODUCT_LAYOUTS, t.productLayout, DEFAULT_THEME.productLayout),
    reviewBadge: pick(REVIEW_BADGES, t.reviewBadge, DEFAULT_THEME.reviewBadge),
    sections: resolveSections(t.sections),
    radius: pick(RADII, t.radius, DEFAULT_THEME.radius),
    spacing: pick(SPACINGS, t.spacing, DEFAULT_THEME.spacing),
    heroTitle: str(t.heroTitle, "", THEME_LIMITS.heroTitle),
    heroText: str(t.heroText, "", THEME_LIMITS.heroText),
    heroCta: str(t.heroCta, DEFAULT_THEME.heroCta, THEME_LIMITS.heroCta) || DEFAULT_THEME.heroCta,
    heroImage:
      image &&
      typeof image.basePath === "string" &&
      Array.isArray(image.widths) &&
      image.widths.length > 0
        ? image
        : null,
    usps: Array.isArray(t.usps)
      ? t.usps
          .filter((u): u is string => typeof u === "string" && u.trim() !== "")
          .slice(0, THEME_LIMITS.usps)
          .map((u) => u.slice(0, THEME_LIMITS.usp))
      : [],
    textBlock: {
      title: str(text.title, "", THEME_LIMITS.textTitle),
      text: str(text.text, "", THEME_LIMITS.textBody),
    },
    advanced: resolveAdvanced(t.advanced),
    templates: resolveTemplates(t.templates),
  };
}

/** Höchstzahl Landingpages mit eigener Vorlage */
export const MAX_PAGE_TEMPLATES = 30;
const PAGE_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

function resolveTemplates(raw: unknown): ShopTheme["templates"] {
  const t = (raw && typeof raw === "object" ? raw : {}) as Partial<
    Record<keyof ShopTheme["templates"], unknown>
  >;
  return {
    home: resolveTemplate(t.home),
    pages: resolvePageTemplates(t.pages),
    product: resolveTemplate(t.product) ?? [],
    category: resolveTemplate(t.category) ?? [],
    header: resolveTemplate(t.header, "header") ?? [],
    footer: resolveTemplate(t.footer, "footer") ?? [],
  };
}

function resolvePageTemplates(raw: unknown): ShopTheme["templates"]["pages"] {
  const out: ShopTheme["templates"]["pages"] = {};
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out;
  for (const [id, value] of Object.entries(raw)) {
    if (Object.keys(out).length >= MAX_PAGE_TEMPLATES) break;
    const sections = PAGE_ID.test(id) ? resolveTemplate(value) : null;
    if (sections) out[id] = sections;
  }
  return out;
}

/** Abschnitte der Startseite: die gespeicherte Vorlage oder – solange es keine gibt – die alten Felder */
export const homeSections = (theme: ShopTheme): SectionInstance[] =>
  theme.templates.home ?? legacyHome(theme);

/**
 * Alle Bilder eines Designs: Bannerbild der alten Felder und Bilder in Vorlagen. Bilder werden
 * erst gelöscht, wenn kein Design (live, Entwurf, Version) sie mehr nutzt.
 */
export function themeImages(theme: ShopTheme): NonNullable<ShopTheme["heroImage"]>[] {
  const all = [
    ...(theme.heroImage ? [theme.heroImage] : []),
    ...templateImages(theme.templates.home ?? []),
    ...Object.values(theme.templates.pages).flatMap(templateImages),
    ...[
      theme.templates.product,
      theme.templates.category,
      theme.templates.header,
      theme.templates.footer,
    ].flatMap(templateImages),
  ];
  return [...new Map(all.map((i) => [i.basePath, i])).values()];
}

const FONT_PATH = /^tenants\/[0-9a-f-]{36}\/fonts\/[a-z0-9-]{1,80}\.woff2$/;

/** Gespeichertes Zusatz-CSS noch einmal prüfen – was nicht (mehr) passt, fällt ganz weg */
function resolveCustomCss(raw: unknown): string {
  if (typeof raw !== "string" || raw.trim() === "") return "";
  const result = sanitizeCustomCss(raw);
  return result.ok ? result.css : "";
}

/** Theme v3 aus beliebigem JSON; Unbekanntes fällt auf den neutralen Wert zurück */
export function resolveAdvanced(raw: unknown): AdvancedTheme {
  const a = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const d = DEFAULT_ADVANCED;
  const obj = (v: unknown) => (v && typeof v === "object" ? (v as Record<string, unknown>) : {});
  const bool = (v: unknown, fallback: boolean) => (typeof v === "boolean" ? v : fallback);
  const colorsRaw = obj(a.colors);
  const colors = Object.fromEntries(
    (Object.keys(ADVANCED_COLORS) as AdvancedColor[]).map((key) => {
      const v = colorsRaw[key];
      return [key, typeof v === "string" && HEX.test(v) ? v.toLowerCase() : null];
    }),
  ) as AdvancedTheme["colors"];
  const custom = obj(a.customFont);
  const customFont =
    typeof custom.path === "string" &&
    FONT_PATH.test(custom.path) &&
    typeof custom.name === "string" &&
    custom.name.trim() !== ""
      ? { name: custom.name.trim().slice(0, 60), path: custom.path }
      : null;
  const font = (v: unknown): FontChoice | null =>
    v === CUSTOM_FONT
      ? customFont
        ? CUSTOM_FONT
        : null
      : typeof v === "string" && Object.hasOwn(FONTS, v)
        ? (v as FontName)
        : null;
  const button = obj(a.button);
  const card = obj(a.card);
  const header = obj(a.header);
  const hero = obj(a.hero);
  const overlay = Number(hero.overlay);
  const spacing = Number(a.spacingScale);
  return {
    colors,
    headingFont: font(a.headingFont),
    bodyFont: font(a.bodyFont),
    customFont,
    typeScale: pick(TYPE_SCALES, a.typeScale, d.typeScale),
    headingWeight: pick(HEADING_WEIGHTS, a.headingWeight, d.headingWeight),
    headingTracking: pick(TRACKINGS, a.headingTracking, d.headingTracking),
    headingUppercase: bool(a.headingUppercase, d.headingUppercase),
    button: {
      style: pick(BUTTON_STYLES, button.style, d.button.style),
      shadow: bool(button.shadow, d.button.shadow),
      uppercase: bool(button.uppercase, d.button.uppercase),
    },
    card: {
      border: bool(card.border, d.card.border),
      shadow: pick(CARD_SHADOWS, card.shadow, d.card.shadow),
    },
    tileAspect: pick(TILE_ASPECTS, a.tileAspect, d.tileAspect),
    header: {
      logo: header.logo === "mitte" ? "mitte" : "links",
      transparent: bool(header.transparent, d.header.transparent),
    },
    hero: {
      height: pick(HERO_HEIGHTS, hero.height, d.hero.height),
      overlay:
        hero.overlay !== null && hero.overlay !== undefined && Number.isFinite(overlay)
          ? Math.min(Math.max(Math.round(overlay), 0), HERO_OVERLAY_MAX)
          : d.hero.overlay,
      align: hero.align === "mitte" ? "mitte" : "links",
    },
    customCss: resolveCustomCss(a.customCss),
    spacingScale:
      a.spacingScale === null || a.spacingScale === undefined || !Number.isFinite(spacing)
        ? null
        : Math.round(Math.min(Math.max(spacing, SPACING_SCALE.min), SPACING_SCALE.max) * 100) / 100,
  };
}

/** Theme für die Darstellung: ohne Recht auf erweiterte Gestaltung (Tarif Start) die neutralen Werte */
export function effectiveTheme(theme: ShopTheme, advancedAllowed: boolean): ShopTheme {
  return advancedAllowed ? theme : { ...theme, advanced: DEFAULT_ADVANCED };
}

function luminance(hex: string): number {
  const channel = (i: number) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
}

/** Kontrastverhältnis nach WCAG (1–21) */
export function contrastRatio(a: string, b: string): number {
  const [l1, l2] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (l1 + 0.05) / (l2 + 0.05);
}

/** Textfarbe auf einer Fläche: Weiß oder fast Schwarz, je nachdem was mehr Kontrast hat. */
export function readableOn(hex: string): "#ffffff" | "#111418" {
  return contrastRatio(hex, "#ffffff") >= contrastRatio(hex, "#111418") ? "#ffffff" : "#111418";
}

/** Hauptfarbe auf Weiß gut lesbar? (WCAG AA für normalen Text: 4,5:1) */
export function brandReadable(hex: string): boolean {
  return contrastRatio(hex, "#ffffff") >= 4.5;
}

export interface ThemeProblem {
  /** Feld wie im Eingabe-Schema, bei Theme v3 z. B. „advanced.colors.text“ */
  field: string;
  message: string;
}

/**
 * Kontrast nach WCAG AA, auf dem Server vor jedem Speichern: Hauptfarbe als Text auf Weiß
 * (Links, Preise) und Schrift auf Knöpfen und Flächen (≥ 4,5 : 1). Zu schwache Farben werden mit
 * Begründung abgelehnt, nicht still verändert – Claude und Händler sehen, was sie ändern müssen.
 */
export function themeProblems(
  theme: Pick<ShopTheme, "brandColor" | "surfaceColor"> & { advanced?: AdvancedTheme },
): ThemeProblem[] {
  const problems: ThemeProblem[] = [];
  const fmt = (n: number) => n.toFixed(1).replace(".", ",");
  const onWhite = contrastRatio(theme.brandColor, "#ffffff");
  if (onWhite < 4.5) {
    problems.push({
      field: "brandColor",
      message: `Die Hauptfarbe ist als Text auf Weiß schwer lesbar (${fmt(onWhite)} : 1, nötig 4,5 : 1). Etwas dunkler wählen.`,
    });
  }
  const onBrand = contrastRatio(theme.brandColor, readableOn(theme.brandColor));
  if (onBrand < 4.5) {
    problems.push({
      field: "brandColor",
      message: `Schrift auf Knöpfen in der Hauptfarbe ist schwer lesbar (${fmt(onBrand)} : 1).`,
    });
  }
  const onSurface = contrastRatio(theme.surfaceColor, readableOn(theme.surfaceColor));
  if (onSurface < 4.5) {
    problems.push({
      field: "surfaceColor",
      message: `Text auf der Flächenfarbe ist schwer lesbar (${fmt(onSurface)} : 1, nötig 4,5 : 1). Heller oder dunkler wählen.`,
    });
  }
  if (theme.advanced) problems.push(...advancedProblems(theme.brandColor, theme.advanced));
  return problems;
}

/**
 * Standardfarben des Templates (hell), wenn Theme v3 eine Farbe offen lässt – entsprechen den
 * Tokens in apps/storefront/src/app/globals.css; Startwerte der Farbwähler im Admin.
 */
export const TEMPLATE_COLORS: Record<AdvancedColor, string> = {
  background: "#ffffff",
  card: "#ffffff",
  text: "#1f2430",
  muted: "#5f6573",
  border: "#e3e5ea",
  header: "#ffffff",
  footer: "#f5f6f8",
};

/**
 * Kontrast der erweiterten Farben (WCAG AA, 4,5 : 1): Text und Nebentext auf Hintergrund und
 * Karten, Hauptfarbe als Link auf dem Hintergrund, Schrift in Kopf- und Fußzeile.
 */
function advancedProblems(brand: string, a: AdvancedTheme): ThemeProblem[] {
  const c = a.colors;
  const bg = c.background ?? TEMPLATE_COLORS.background;
  const card = c.card ?? TEMPLATE_COLORS.card;
  const text = c.text ?? TEMPLATE_COLORS.text;
  const muted = c.muted ?? TEMPLATE_COLORS.muted;
  // Abgerundet, sonst stünde bei 4,47 : 1 „4,5 : 1, nötig 4,5 : 1“ da
  const fmt = (n: number) => (Math.floor(n * 10) / 10).toFixed(1).replace(".", ",");
  const checks: [string, string, string, string][] = [
    ["advanced.colors.text", text, bg, "Text auf dem Hintergrund"],
    ["advanced.colors.text", text, card, "Text auf Karten und Flächen"],
    ["advanced.colors.muted", muted, bg, "Nebentext auf dem Hintergrund"],
    ["advanced.colors.muted", muted, card, "Nebentext auf Karten"],
  ];
  if (c.background)
    checks.push([
      "advanced.colors.background",
      brand,
      bg,
      "Die Hauptfarbe (Links, Preise) auf dem Hintergrund",
    ]);
  if (c.card && c.card !== c.background)
    checks.push(["advanced.colors.card", brand, card, "Die Hauptfarbe auf Karten"]);
  if (c.header)
    checks.push([
      "advanced.colors.header",
      readableOn(c.header),
      c.header,
      "Schrift in der Kopfzeile",
    ]);
  if (c.footer)
    checks.push([
      "advanced.colors.footer",
      readableOn(c.footer),
      c.footer,
      "Schrift in der Fußzeile",
    ]);
  const problems: ThemeProblem[] = [];
  for (const [field, fg, back, label] of checks) {
    const ratio = contrastRatio(fg, back);
    if (ratio < 4.5 && !problems.some((p) => p.field === field)) {
      problems.push({
        field,
        message: `${label} ist schwer lesbar (${fmt(ratio)} : 1, nötig 4,5 : 1).`,
      });
    }
  }
  return problems;
}

const FIELD_LABELS: Record<keyof ShopTheme, string> = {
  brandColor: "Hauptfarbe",
  surfaceColor: "Flächenfarbe",
  fontPair: "Schrift",
  homeLayout: "Layout der Startseite",
  productLayout: "Layout der Produktseite",
  reviewBadge: "Bewertungs-Siegel",
  sections: "Abschnitte der Startseite",
  radius: "Ecken",
  spacing: "Abstände",
  heroTitle: "Banner-Überschrift",
  heroText: "Banner-Text",
  heroCta: "Banner-Knopf",
  heroImage: "Bannerbild",
  usps: "Vorteile",
  textBlock: "Textblock",
  advanced: "Erweiterte Gestaltung",
  templates: "Seiten",
};

/** Was unterscheidet zwei Designs? Bezeichnungen für den Vergleich Live/Entwurf */
export function themeDiff(a: ShopTheme, b: ShopTheme): string[] {
  return (Object.keys(FIELD_LABELS) as (keyof ShopTheme)[])
    .filter((key) => JSON.stringify(a[key]) !== JSON.stringify(b[key]))
    .map((key) => FIELD_LABELS[key]);
}

const FIX_LABELS: Record<string, string> = {
  brandColor: "Hauptfarbe",
  surfaceColor: "Flächenfarbe",
  "advanced.colors.text": "Textfarbe",
  "advanced.colors.muted": "Nebentext",
  "advanced.colors.header": "Kopfzeile",
  "advanced.colors.footer": "Fußzeile",
};

function mixHex(hex: string, toward: "#000000" | "#ffffff", t: number): string {
  const channel = (i: number) => {
    const a = parseInt(hex.slice(i, i + 2), 16);
    const b = parseInt(toward.slice(i, i + 2), 16);
    return Math.round(a + (b - a) * t)
      .toString(16)
      .padStart(2, "0");
  };
  return `#${channel(1)}${channel(3)}${channel(5)}`;
}

function colorAt(theme: ShopTheme, field: string): string | null {
  if (field === "brandColor") return theme.brandColor;
  if (field === "surfaceColor") return theme.surfaceColor;
  const key = field.replace("advanced.colors.", "") as AdvancedColor;
  return theme.advanced.colors[key] ?? null;
}

function withColor(theme: ShopTheme, field: string, color: string): ShopTheme {
  if (field === "brandColor") return { ...theme, brandColor: color };
  if (field === "surfaceColor") return { ...theme, surfaceColor: color };
  const key = field.replace("advanced.colors.", "") as AdvancedColor;
  return {
    ...theme,
    advanced: { ...theme.advanced, colors: { ...theme.advanced.colors, [key]: color } },
  };
}

/**
 * Bei der Übernahme eines Entwurfs (Sprint G5): zu schwache Farben so wenig wie nötig dunkler
 * oder heller machen, bis sie lesbar sind (WCAG AA) – statt abzulehnen. Hintergrund und Karten
 * bleiben, angepasst wird die Farbe davor (bei „Hauptfarbe auf dem Hintergrund“ die Hauptfarbe).
 * Zurück kommt das Theme und was geändert wurde; was sich nicht lösen ließ, meldet themeProblems.
 */
export function ensureReadable(theme: ShopTheme): { theme: ShopTheme; adjusted: string[] } {
  let current = theme;
  const adjusted: string[] = [];
  for (let round = 0; round < 12; round++) {
    const problem = themeProblems(current)[0];
    if (!problem) break;
    const field =
      problem.field === "advanced.colors.background" || problem.field === "advanced.colors.card"
        ? "brandColor"
        : problem.field;
    const original = colorAt(current, field);
    if (!original) break;
    const solves = (candidate: string) =>
      !themeProblems(withColor(current, field, candidate)).some(
        (p) => p.field === problem.field || p.field === field,
      );
    let fixed: string | null = null;
    for (let step = 1; step <= 20 && !fixed; step++) {
      for (const toward of ["#000000", "#ffffff"] as const) {
        const candidate = mixHex(original, toward, step / 20);
        if (solves(candidate)) {
          fixed = candidate;
          break;
        }
      }
    }
    if (!fixed) break;
    current = withColor(current, field, fixed);
    adjusted.push(`${FIX_LABELS[field] ?? field}: ${original} → ${fixed} (besser lesbar)`);
  }
  return { theme: current, adjusted };
}
