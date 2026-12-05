import { FONTS, type FontName, type ImportReport } from "@wawisys/db";
import type { ThemeInput } from "./theme-input";

/*
 * Entwurf übernehmen (Sprint G5, ENTSCHEIDUNGEN 43): Design-Tokens im W3C-Format („Design Tokens
 * Community Group“, wie Figma-Plugins wie Tokens Studio sie exportieren) → Eingabe für das
 * Shop-Theme. Zugeordnet wird über die Namen der Tokens („color.primary“, „font.heading“ …).
 * Was nicht passt, landet im Bericht – nichts wird erfunden. Claude ruft das über
 * wawisys_design_import auf, der Admin über den Datei-Upload.
 */

export interface FlatToken {
  /** Pfad in Kleinbuchstaben, mit Punkten: „color.text.muted“ */
  path: string;
  type: string | null;
  value: unknown;
}

const MAX_TOKENS = 2000;

/** Gruppen auflösen; Tokens haben $value (W3C) bzw. value (Tokens Studio, alt) */
export function flattenTokens(raw: unknown): FlatToken[] {
  const out: FlatToken[] = [];
  const walk = (node: unknown, path: string[], inheritedType: string | null) => {
    if (out.length >= MAX_TOKENS || !node || typeof node !== "object" || Array.isArray(node)) {
      return;
    }
    const obj = node as Record<string, unknown>;
    const type =
      typeof obj.$type === "string"
        ? obj.$type
        : typeof obj.type === "string"
          ? obj.type
          : inheritedType;
    if ("$value" in obj || ("value" in obj && path.length > 0 && typeof obj.type === "string")) {
      out.push({ path: path.join(".").toLowerCase(), type, value: obj.$value ?? obj.value });
      return;
    }
    for (const [key, child] of Object.entries(obj)) {
      if (key.startsWith("$")) continue;
      walk(child, [...path, key], type);
    }
  };
  walk(raw, [], null);
  return out;
}

/** Farbe als #rrggbb – aus „#RRGGBB“, „#RRGGBBAA“ (Transparenz entfällt), „#RGB“ oder { hex } */
export function tokenColor(value: unknown): string | null {
  const text =
    typeof value === "string"
      ? value.trim()
      : value && typeof value === "object" && typeof (value as { hex?: unknown }).hex === "string"
        ? (value as { hex: string }).hex
        : null;
  if (!text) return null;
  const short = /^#([0-9a-f])([0-9a-f])([0-9a-f])$/i.exec(text);
  if (short)
    return `#${short[1]}${short[1]}${short[2]}${short[2]}${short[3]}${short[3]}`.toLowerCase();
  const long = /^#([0-9a-f]{6})(?:[0-9a-f]{2})?$/i.exec(text);
  return long ? `#${long[1]!.toLowerCase()}` : null;
}

/** Pixel aus „8px“, „0.5rem“ (16 px je rem), 8 oder { value, unit } */
function tokenPixels(value: unknown): number | null {
  if (typeof value === "number") return value;
  if (value && typeof value === "object") {
    const v = value as { value?: unknown; unit?: unknown };
    if (typeof v.value === "number") return v.unit === "rem" ? v.value * 16 : v.value;
  }
  if (typeof value !== "string") return null;
  const m = /^(-?\d+(?:\.\d+)?)(px|rem)?$/.exec(value.trim());
  if (!m) return null;
  return m[2] === "rem" ? Number(m[1]) * 16 : Number(m[1]);
}

const SERIF_HINTS =
  /serif|garamond|times|georgia|baskerville|caslon|bodoni|didot|merriweather|playfair|lora|fraunces|cormorant|cardo|crimson|spectral|alegreya|libre caslon|prata|gloock|domine|bitter|vollkorn|literata|newsreader/i;

/** Schrift aus der Auswahl; sonst eine ähnliche – mit Vermerk im Bericht */
function matchFont(family: string): { font: FontName; exact: boolean } {
  const wanted = family.split(",")[0]!.replace(/["']/g, "").trim().toLowerCase();
  const exact = (Object.keys(FONTS) as FontName[]).find((f) => f.toLowerCase() === wanted);
  if (exact) return { font: exact, exact: true };
  // Auch die Ersatzangabe zählt: „Cardo, serif“
  const generic = family
    .toLowerCase()
    .split(",")
    .map((f) => f.replace(/["']/g, "").trim());
  const serif =
    (SERIF_HINTS.test(wanted) && !/sans/i.test(wanted)) ||
    (generic.includes("serif") && !generic.includes("sans-serif"));
  return { font: serif ? "Source Serif 4" : "Inter", exact: false };
}

/** Rollen der Farben: erste passende Regel gewinnt, spezifische zuerst */
const COLOR_RULES: [RegExp, string, string][] = [
  [
    /(muted|subtle|secondary|tertiary).*(text|fg|foreground)|(text|fg|foreground).*(muted|subtle|secondary|tertiary)/,
    "advanced.colors.muted",
    "Nebentext",
  ],
  [/header|navbar|topbar|nav\b/, "advanced.colors.header", "Kopfzeile"],
  [/footer/, "advanced.colors.footer", "Fußzeile"],
  [/border|stroke|divider|outline|line\b/, "advanced.colors.border", "Linien"],
  [
    /(^|\.)(text|fg|foreground|on-?background|body)(\.|$)|text\.(default|primary|base)/,
    "advanced.colors.text",
    "Text",
  ],
  [/primary|brand|accent|action|cta/, "brandColor", "Hauptfarbe"],
  [/(^|\.)(background|bg|canvas|page)(\.|$)/, "advanced.colors.background", "Hintergrund"],
  [/surface|card|panel|elevated|container/, "advanced.colors.card", "Karten und Flächen"],
  [/secondary|highlight|tint|hero|banner/, "surfaceColor", "Flächenfarbe"],
];

export interface MappedImport {
  input: ThemeInput;
  report: Omit<ImportReport, "source">;
}

/** Tokens → Eingabe fürs Theme plus Bericht */
export function mapTokens(raw: unknown): MappedImport {
  const tokens = flattenTokens(raw);
  const applied: string[] = [];
  const adjusted: string[] = [];
  const unsupported: string[] = [];
  const used = new Set<string>();
  const input: ThemeInput = {};
  const advanced: NonNullable<ThemeInput["advanced"]> = {};
  const colors: NonNullable<NonNullable<ThemeInput["advanced"]>["colors"]> = {};

  // Farben: je Rolle die passendste Stufe – „default“, „base“, „500“ vor anderen, sonst die
  // mittlere einer Palette (color.primary.100 … 900 → nicht die hellste)
  const colorTokens = tokens.filter(
    (t) => (t.type === "color" || t.type === null) && tokenColor(t.value),
  );
  const taken = new Set<FlatToken>();
  for (const [pattern, field, label] of COLOR_RULES) {
    const candidates = colorTokens.filter((t) => !taken.has(t) && pattern.test(t.path));
    if (candidates.length === 0) continue;
    const preferred =
      candidates.find((t) => /(\.|^)(default|base|main|500)$/.test(t.path)) ??
      candidates.find((t) => /(\.|^)(600|400)$/.test(t.path)) ??
      candidates[Math.floor((candidates.length - 1) / 2)]!;
    // Alle Stufen derselben Palette (.100 bis .900) sind damit vergeben
    const shade = /\.(\d+|default|base|main)$/.test(preferred.path);
    const family = preferred.path.replace(/\.[^.]+$/, "");
    taken.add(preferred);
    if (shade) {
      for (const t of candidates) if (t.path.startsWith(`${family}.`)) taken.add(t);
    }
    const color = tokenColor(preferred.value)!;
    used.add(field);
    if (field === "brandColor") input.brandColor = color;
    else if (field === "surfaceColor") input.surfaceColor = color;
    else colors[field.replace("advanced.colors.", "") as keyof typeof colors] = color;
    applied.push(`${label}: ${color} (${preferred.path})`);
  }
  const leftover = colorTokens.filter((t) => !taken.has(t)).length;
  if (leftover > 0) unsupported.push(`${leftover} weitere Farben ohne passende Stelle im Shop`);
  if (Object.keys(colors).length > 0) advanced.colors = colors;

  // Schriften: Überschrift und Text
  const fontTokens = tokens.filter(
    (t) =>
      (t.type === "fontFamily" || /font.?family|typeface/.test(t.path)) &&
      (typeof t.value === "string" || Array.isArray(t.value)),
  );
  const familyOf = (t: FlatToken) =>
    Array.isArray(t.value) ? String(t.value[0]) : String(t.value);
  const heading = fontTokens.find((t) => /heading|display|title|headline/.test(t.path));
  const body =
    fontTokens.find((t) => t !== heading && /body|text|base|paragraph|sans|default/.test(t.path)) ??
    fontTokens.find((t) => t !== heading);
  for (const [token, key, label] of [
    [heading, "headingFont", "Überschriften"],
    [body, "bodyFont", "Text"],
  ] as const) {
    if (!token) continue;
    const family = familyOf(token);
    const match = matchFont(family);
    advanced[key] = match.font;
    if (match.exact) applied.push(`${label}: ${match.font}`);
    else {
      adjusted.push(
        `${label}: „${family}“ gibt es nicht in der Auswahl – ähnlich: ${match.font}. Die Originalschrift kannst du als WOFF2 hochladen.`,
      );
    }
  }

  // Ecken
  const radii = tokens
    .filter((t) => /radius|corner|rounded/.test(t.path))
    .map((t) => tokenPixels(t.value))
    .filter((n): n is number => n !== null && n >= 0)
    .sort((a, b) => a - b);
  if (radii.length > 0) {
    const median = radii[Math.floor(radii.length / 2)]!;
    input.radius = median <= 6 ? "eckig" : median <= 14 ? "weich" : "rund";
    applied.push(`Ecken: ${input.radius} (aus ${median} px)`);
  }

  // Schatten → Karten mit leichtem Schatten
  if (tokens.some((t) => t.type === "shadow" || /shadow|elevation/.test(t.path))) {
    advanced.card = { shadow: "leicht" };
    applied.push("Karten: leichter Schatten (Schatten-Tokens vorhanden)");
  }

  const handled = tokens.filter(
    (t) =>
      tokenColor(t.value) ||
      fontTokens.includes(t) ||
      /radius|corner|rounded|shadow|elevation/.test(t.path),
  ).length;
  if (tokens.length > handled) {
    unsupported.push(
      `${tokens.length - handled} weitere Tokens (z. B. Abstände, Schriftgrößen) – der Shop nutzt dafür feste, geprüfte Stufen`,
    );
  }
  if (tokens.length === 0) unsupported.push("Keine Tokens gefunden – ist es eine W3C-Token-Datei?");
  if (Object.keys(advanced).length > 0) input.advanced = advanced;
  return { input, report: { applied, adjusted, unsupported } };
}
