import { inflateRawSync } from "node:zlib";
import type { ThemeInput } from "./theme-input";
import { cssColor } from "./site-design";

/*
 * Design-Export eines anderen Systems übernehmen (Phase U, Schritt U2): Shopify-Theme (ZIP),
 * WordPress-Block-Theme (theme.json), Shopware 6 (Theme-Konfiguration über die API) und
 * W3C-Design-Tokens. Alles wird zu Tokens mit eindeutigen Rollen (color.brand, color.text …)
 * und läuft dann durch dieselbe Zuordnung wie Website und Figma (design-import.ts).
 * Reine Funktionen; Hochladen und Speichern stehen in der Route bzw. site-design-fetch.ts.
 */

export class ThemeExportError extends Error {}

export interface ExportDesign {
  source: string;
  tokens: Record<string, unknown>;
  theme: ThemeInput;
  notes: string[];
}

/* ---------------- ZIP (nur lesen, nur was wir brauchen) ---------------- */

const MAX_ENTRY = 4 * 1024 * 1024;

/** Dateien eines ZIP-Archivs; `pick` wählt aus, was entpackt wird (höchstens 4 MB je Datei) */
export function readZip(buf: Buffer, pick: (name: string) => boolean): Map<string, Buffer> {
  // Ende des zentralen Verzeichnisses: Signatur 0x06054b50, von hinten suchen
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65_557); i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new ThemeExportError("Die Datei ist kein ZIP-Archiv.");
  const count = buf.readUInt16LE(eocd + 10);
  let offset = buf.readUInt32LE(eocd + 16);
  const out = new Map<string, Buffer>();
  for (let n = 0; n < count && offset + 46 <= buf.length; n++) {
    if (buf.readUInt32LE(offset) !== 0x02014b50) break;
    const method = buf.readUInt16LE(offset + 10);
    const compressed = buf.readUInt32LE(offset + 20);
    const size = buf.readUInt32LE(offset + 24);
    const nameLength = buf.readUInt16LE(offset + 28);
    const extraLength = buf.readUInt16LE(offset + 30);
    const commentLength = buf.readUInt16LE(offset + 32);
    const local = buf.readUInt32LE(offset + 42);
    const name = buf.toString("utf8", offset + 46, offset + 46 + nameLength);
    offset += 46 + nameLength + extraLength + commentLength;
    if (!pick(name) || size > MAX_ENTRY) continue;
    if (local + 30 > buf.length || buf.readUInt32LE(local) !== 0x04034b50) continue;
    const start = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
    const data = buf.subarray(start, start + compressed);
    try {
      if (method === 0) out.set(name, Buffer.from(data));
      else if (method === 8) out.set(name, inflateRawSync(data, { maxOutputLength: MAX_ENTRY }));
    } catch {
      /* beschädigte Datei übergehen */
    }
  }
  return out;
}

/* ---------------- Hilfen ---------------- */

const color = (value: unknown): string | null =>
  typeof value === "string" ? cssColor(value) : null;

function put(
  tokens: Record<string, Record<string, unknown>>,
  group: string,
  key: string,
  $type: string,
  $value: unknown,
) {
  if ($value === null || $value === undefined || $value === "") return;
  (tokens[group] ??= {})[key] ??= { $type, $value };
}

/** Kommentare (/* … *\/) entfernen – Shopify schreibt sie über settings_data.json */
function parseJson(text: string): unknown {
  const clean = text.replace(/^﻿/, "").replace(/^\s*\/\*[\s\S]*?\*\/\s*/, "");
  try {
    return JSON.parse(clean);
  } catch {
    throw new ThemeExportError("Die Datei enthält kein gültiges JSON.");
  }
}

const isObject = (v: unknown): v is Record<string, unknown> =>
  Boolean(v) && typeof v === "object" && !Array.isArray(v);

/* ---------------- Shopify ---------------- */

/** „assistant_n4“ → „Assistant“, „playfair_display_i7“ → „Playfair Display“ */
export function shopifyFont(handle: unknown): string | null {
  if (typeof handle !== "string" || !handle) return null;
  const base = handle.replace(/_[nio]\d$/, "");
  return base
    .split("_")
    .map((w) => (w.length > 0 ? w[0]!.toUpperCase() + w.slice(1) : w))
    .join(" ");
}

export function fromShopifySettings(raw: unknown): ExportDesign {
  if (!isObject(raw)) throw new ThemeExportError("settings_data.json ist leer.");
  const presets = isObject(raw.presets) ? raw.presets : {};
  const current =
    typeof raw.current === "string"
      ? presets[raw.current]
      : isObject(raw.current)
        ? raw.current
        : null;
  const settings: Record<string, unknown> = isObject(current) ? current : {};
  const tokens: Record<string, Record<string, unknown>> = {};
  const theme: ThemeInput = {};
  const notes: string[] = [];

  // Dawn ab 2.0: Farbschemata; das erste ist das der Seite
  const schemes = isObject(settings.color_schemes) ? settings.color_schemes : null;
  const first = schemes ? Object.values(schemes).find(isObject) : null;
  const scheme = first && isObject(first.settings) ? first.settings : null;
  if (scheme) {
    put(tokens, "color", "brand", "color", color(scheme.button));
    put(tokens, "color", "background", "color", color(scheme.background));
    put(tokens, "color", "text", "color", color(scheme.text));
    if (schemes && Object.keys(schemes).length > 1)
      notes.push(
        `${Object.keys(schemes).length - 1} weitere Farbschemata für einzelne Abschnitte – der Shop nutzt ein Farbschema`,
      );
  }
  // Ältere Themes (Dawn 1, Debut, Brooklyn …)
  put(
    tokens,
    "color",
    "brand",
    "color",
    color(settings.colors_accent_1 ?? settings.color_button ?? settings.color_primary),
  );
  put(
    tokens,
    "color",
    "background",
    "color",
    color(settings.colors_background_1 ?? settings.color_body_bg ?? settings.color_background),
  );
  put(
    tokens,
    "color",
    "text",
    "color",
    color(settings.colors_text ?? settings.color_body_text ?? settings.color_text),
  );
  put(tokens, "color", "border", "color", color(settings.color_borders));
  const header = color(settings.color_header ?? settings.header_background);
  if (header) (tokens.color ??= {}).header = { background: { $type: "color", $value: header } };

  // Schriften
  put(
    tokens,
    "font",
    "heading",
    "fontFamily",
    shopifyFont(settings.type_header_font ?? settings.type_header_family),
  );
  put(
    tokens,
    "font",
    "body",
    "fontFamily",
    shopifyFont(settings.type_body_font ?? settings.type_base_family),
  );

  // Ecken und Schatten
  const radius = settings.buttons_radius ?? settings.button_border_radius;
  if (typeof radius === "number") put(tokens, "radius", "button", "dimension", `${radius}px`);
  if (typeof settings.card_shadow_opacity === "number" && settings.card_shadow_opacity > 0)
    put(tokens, "shadow", "card", "shadow", "0 2px 6px rgba(0,0,0,.1)");
  if (settings.type_header_uppercase === true || settings.type_headings_uppercase === true)
    theme.advanced = { headingUppercase: true };
  if (settings.logo || settings.logo_image)
    notes.push("Das Logo steckt nicht im Theme-Export – bitte im Firmenprofil hochladen");

  if (!tokens.color && !tokens.font)
    throw new ThemeExportError(
      "In diesem Shopify-Theme haben wir keine Farben oder Schriften gefunden.",
    );
  return { source: "Shopify-Theme", tokens, theme, notes };
}

/* ---------------- WordPress theme.json ---------------- */

export function fromThemeJson(raw: unknown): ExportDesign {
  if (!isObject(raw)) throw new ThemeExportError("theme.json ist leer.");
  const settings = isObject(raw.settings) ? raw.settings : {};
  const styles = isObject(raw.styles) ? raw.styles : {};
  const list = (v: unknown): Record<string, unknown>[] =>
    Array.isArray(v) ? v.filter(isObject) : isObject(v) ? Object.values(v).flatMap(list) : [];

  const palette = new Map<string, string>();
  for (const entry of list(isObject(settings.color) ? settings.color.palette : null)) {
    const c = color(entry.color);
    if (typeof entry.slug === "string" && c) palette.set(entry.slug, c);
  }
  const families = new Map<string, string>();
  for (const entry of list(
    isObject(settings.typography) ? settings.typography.fontFamilies : null,
  )) {
    if (typeof entry.slug === "string" && typeof entry.fontFamily === "string")
      families.set(entry.slug, entry.fontFamily);
  }
  // „var:preset|color|base“ und „var(--wp--preset--color--base)“
  const ref = (value: unknown, kind: "color" | "font-family", map: Map<string, string>) => {
    if (typeof value !== "string") return null;
    const m = /var(?::preset\||\(--wp--preset--)(color|font-family)(?:\||--)([\w-]+)/.exec(value);
    if (m && m[1] === kind) return map.get(m[2]!) ?? null;
    return kind === "color" ? color(value) : value;
  };
  const at = (path: string[]): unknown =>
    path.reduce<unknown>((node, key) => (isObject(node) ? node[key] : undefined), styles);

  const tokens: Record<string, Record<string, unknown>> = {};
  put(tokens, "color", "background", "color", ref(at(["color", "background"]), "color", palette));
  put(tokens, "color", "text", "color", ref(at(["color", "text"]), "color", palette));
  put(
    tokens,
    "color",
    "brand",
    "color",
    ref(at(["elements", "button", "color", "background"]), "color", palette),
  );
  put(
    tokens,
    "color",
    "brand",
    "color",
    ref(at(["elements", "link", "color", "text"]), "color", palette),
  );
  // Ohne Styles: übliche Namen der Palette (Twenty Twenty-Four: base, contrast, accent)
  put(tokens, "color", "background", "color", palette.get("base") ?? palette.get("background"));
  put(
    tokens,
    "color",
    "text",
    "color",
    palette.get("contrast") ?? palette.get("foreground") ?? palette.get("text"),
  );
  put(
    tokens,
    "color",
    "brand",
    "color",
    palette.get("primary") ?? palette.get("accent") ?? palette.get("accent-1"),
  );
  put(
    tokens,
    "font",
    "body",
    "fontFamily",
    ref(at(["typography", "fontFamily"]), "font-family", families),
  );
  put(
    tokens,
    "font",
    "heading",
    "fontFamily",
    ref(at(["elements", "heading", "typography", "fontFamily"]), "font-family", families),
  );
  const radius = at(["elements", "button", "border", "radius"]);
  if (typeof radius === "string" && /^\d/.test(radius))
    put(tokens, "radius", "button", "dimension", radius);

  const theme: ThemeInput = {};
  if (at(["elements", "heading", "typography", "textTransform"]) === "uppercase")
    theme.advanced = { headingUppercase: true };
  const notes: string[] = [];
  const leftover = palette.size - (tokens.color ? Object.keys(tokens.color).length : 0);
  if (leftover > 0)
    notes.push(`${leftover} weitere Farben der Palette ohne feste Rolle – nicht übernommen`);
  if (!tokens.color && !tokens.font)
    throw new ThemeExportError(
      "In dieser theme.json haben wir keine Farben oder Schriften gefunden.",
    );
  return { source: "WordPress-Theme (theme.json)", tokens, theme, notes };
}

/* ---------------- Shopware 6 ---------------- */

/** Felder der Theme-Konfiguration ({ "sw-color-brand-primary": { value } }) */
export function fromShopwareConfig(fields: Record<string, unknown>): ExportDesign {
  const value = (name: string) => {
    const field = fields[name];
    return isObject(field) ? field.value : field;
  };
  const tokens: Record<string, Record<string, unknown>> = {};
  put(
    tokens,
    "color",
    "brand",
    "color",
    color(value("sw-color-buy-button")) ?? color(value("sw-color-brand-primary")),
  );
  put(tokens, "color", "background", "color", color(value("sw-background-color")));
  put(tokens, "color", "text", "color", color(value("sw-text-color")));
  put(tokens, "color", "border", "color", color(value("sw-border-color")));
  const family = (v: unknown) => (typeof v === "string" ? v.replace(/^'|'$/g, "") : null);
  put(tokens, "font", "body", "fontFamily", family(value("sw-font-family-base")));
  put(tokens, "font", "heading", "fontFamily", family(value("sw-font-family-headline")));
  const radius = value("sw-border-radius-default");
  if (typeof radius === "string" && /^\d/.test(radius))
    put(tokens, "radius", "button", "dimension", radius);
  const notes: string[] = [];
  if (value("sw-logo-desktop"))
    notes.push(
      "Das Logo bitte im Firmenprofil hochladen – es liegt in der Shopware-Medienverwaltung",
    );
  if (!tokens.color && !tokens.font)
    throw new ThemeExportError(
      "In der Shopware-Theme-Konfiguration haben wir keine Farben oder Schriften gefunden.",
    );
  return { source: "Shopware-Theme", tokens, theme: {}, notes };
}

/* ---------------- Erkennen ---------------- */

/** Datei erkennen und auslesen: Shopify-ZIP, theme.json oder W3C-Tokens */
export function readThemeExport(fileName: string, buf: Buffer): ExportDesign {
  const isZip = buf.length > 4 && buf.readUInt32LE(0) === 0x04034b50;
  if (isZip) {
    const files = readZip(buf, (n) => /(^|\/)(config\/settings_data\.json|theme\.json)$/.test(n));
    const shopify = [...files].find(([n]) => n.endsWith("config/settings_data.json"));
    if (shopify) return fromShopifySettings(parseJson(shopify[1].toString("utf8")));
    const wp = [...files].find(([n]) => n.endsWith("theme.json"));
    if (wp) return fromThemeJson(parseJson(wp[1].toString("utf8")));
    throw new ThemeExportError(
      "Im ZIP fehlt config/settings_data.json (Shopify) bzw. theme.json (WordPress).",
    );
  }
  const json = parseJson(buf.toString("utf8"));
  if (
    isObject(json) &&
    (isObject(json.settings) || isObject(json.styles)) &&
    ("version" in json || "$schema" in json)
  )
    return fromThemeJson(json);
  if (isObject(json) && ("current" in json || "presets" in json)) return fromShopifySettings(json);
  if (JSON.stringify(json).includes('"$value"') || JSON.stringify(json).includes('"value"'))
    return {
      source: `Token-Datei ${fileName}`.slice(0, 120),
      tokens: json as Record<string, unknown>,
      theme: {},
      notes: [],
    };
  throw new ThemeExportError(
    "Diese Datei kennen wir nicht. Möglich sind ein Shopify-Theme (ZIP), eine WordPress-theme.json oder Design-Tokens (JSON).",
  );
}
