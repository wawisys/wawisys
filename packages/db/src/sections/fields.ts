/*
 * Feldtypen der Abschnitte und Blöcke (Phase W, SEITEN-BAUKASTEN.md). Jeder Feldtyp beschreibt
 * sich selbst (Bezeichnung, Grenzen, Standardwert) und prüft gespeicherte Werte: Was nicht passt,
 * wird zum Standardwert – nie zu einem Fehler im Shop. Der Admin baut aus derselben Beschreibung
 * das Formular, Claude liest sie über MCP.
 */

import { CONTENT_LIMITS, safeHref } from "../content-rules.js";

export interface ImageValue {
  basePath: string;
  widths: number[];
  width: number;
  height: number;
}

interface Base<K extends string, V> {
  kind: K;
  label: string;
  default: V;
  /** Kurzer Hinweis unter dem Feld */
  help?: string;
}

export type TextField = Base<"text", string> & { max: number };
export type TextareaField = Base<"textarea", string> & { max: number };
/** Textformat der Inhaltsseiten (content-rules.ts), kein HTML */
export type RichtextField = Base<"richtext", string> & { max: number };
/** Bild aus dem eigenen Medienspeicher */
export type ImageField = Base<"image", ImageValue | null>;
/** ID eines Artikels; ob er sichtbar ist, entscheidet der Shop beim Laden */
export type ProductField = Base<"product", string | null>;
export type ProductsField = Base<"products", string[]> & { max: number };
export type CategoryField = Base<"category", string | null>;
/** Linkziel: eigener Pfad, http(s) oder mailto (safeHref); leer = kein Link */
export type LinkField = Base<"link", string>;
export type SelectField<O extends string = string> = Base<"select", O> & {
  options: Record<O, string>;
};
export type RangeField = Base<"range", number> & {
  min: number;
  max: number;
  step: number;
  unit?: string;
};
export type ToggleField = Base<"toggle", boolean>;
/** #rrggbb; null = Farbe aus dem Theme */
export type ColorField = Base<"color", string | null>;

export type Field =
  | TextField
  | TextareaField
  | RichtextField
  | ImageField
  | ProductField
  | ProductsField
  | CategoryField
  | LinkField
  | SelectField
  | RangeField
  | ToggleField
  | ColorField;

export type FieldKind = Field["kind"];
export type Fields = Record<string, Field>;
export type FieldValue<F extends Field> = F["default"];
export type SettingsOf<S extends Fields> = { [K in keyof S]: FieldValue<S[K]> };

type Opts<F extends Field> = Omit<F, "kind" | "default"> & Partial<Pick<F, "default">>;

export const text = (o: Opts<TextField>): TextField => ({ kind: "text", default: "", ...o });
export const textarea = (o: Opts<TextareaField>): TextareaField => ({
  kind: "textarea",
  default: "",
  ...o,
});
export const richtext = (
  o: Omit<Opts<RichtextField>, "max"> & { max?: number },
): RichtextField => ({
  kind: "richtext",
  default: "",
  max: 20_000,
  ...o,
});
export const image = (o: Opts<ImageField>): ImageField => ({ kind: "image", default: null, ...o });
export const product = (o: Opts<ProductField>): ProductField => ({
  kind: "product",
  default: null,
  ...o,
});
export const products = (o: Opts<ProductsField>): ProductsField => ({
  kind: "products",
  default: [],
  ...o,
});
export const category = (o: Opts<CategoryField>): CategoryField => ({
  kind: "category",
  default: null,
  ...o,
});
export const link = (o: Opts<LinkField>): LinkField => ({ kind: "link", default: "", ...o });
export const select = <O extends string>(
  o: Omit<SelectField<O>, "kind" | "default"> & { default: NoInfer<O> },
): SelectField<O> => ({ kind: "select", ...o });
export const range = (o: Omit<RangeField, "kind" | "step"> & { step?: number }): RangeField => ({
  kind: "range",
  step: 1,
  ...o,
});
export const toggle = (o: Opts<ToggleField>): ToggleField => ({
  kind: "toggle",
  default: false,
  ...o,
});
export const color = (o: Opts<ColorField>): ColorField => ({ kind: "color", default: null, ...o });

const HEX = /^#[0-9a-f]{6}$/i;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** Wie im Medienspeicher (packages/media): relative Pfade ohne „..“ */
const MEDIA_PATH = /^[A-Za-z0-9][A-Za-z0-9/_.-]*$/;
const MAX_IMAGE_WIDTHS = 12;

const str = (v: unknown, max: number, fallback: string) =>
  typeof v === "string" ? v.slice(0, max) : fallback;

function resolveImage(v: unknown): ImageValue | null {
  if (!v || typeof v !== "object") return null;
  const i = v as Partial<Record<keyof ImageValue, unknown>>;
  const positive = (n: unknown): n is number =>
    typeof n === "number" && Number.isInteger(n) && n > 0;
  if (
    typeof i.basePath !== "string" ||
    !MEDIA_PATH.test(i.basePath) ||
    i.basePath.includes("..") ||
    !Array.isArray(i.widths) ||
    i.widths.length === 0 ||
    i.widths.length > MAX_IMAGE_WIDTHS ||
    !i.widths.every(positive) ||
    !positive(i.width) ||
    !positive(i.height)
  )
    return null;
  return { basePath: i.basePath, widths: [...i.widths], width: i.width, height: i.height };
}

/** Gespeicherter Wert → gültiger Wert des Feldes (sonst der Standardwert) */
export function resolveField<F extends Field>(field: F, v: unknown): FieldValue<F> {
  return resolveAny(field, v) as FieldValue<F>;
}

function resolveAny(field: Field, v: unknown): unknown {
  switch (field.kind) {
    case "text":
    case "textarea":
      return str(v, field.max, field.default);
    case "richtext":
      return str(v, Math.min(field.max, CONTENT_LIMITS.body), field.default);
    case "image":
      return v === undefined ? field.default : resolveImage(v);
    case "product":
    case "category":
      return typeof v === "string" && UUID.test(v)
        ? v.toLowerCase()
        : v === null
          ? null
          : field.default;
    case "products":
      return Array.isArray(v)
        ? [
            ...new Set(
              v
                .filter((x): x is string => typeof x === "string" && UUID.test(x))
                .map((x) => x.toLowerCase()),
            ),
          ].slice(0, field.max)
        : field.default;
    case "link":
      if (typeof v !== "string") return field.default;
      return v.trim() === "" ? "" : (safeHref(v) ?? field.default);
    case "select":
      return typeof v === "string" && Object.hasOwn(field.options, v) ? v : field.default;
    case "range": {
      if (typeof v !== "number" || !Number.isFinite(v)) return field.default;
      const clamped = Math.min(field.max, Math.max(field.min, v));
      return Math.round((clamped - field.min) / field.step) * field.step + field.min;
    }
    case "toggle":
      return typeof v === "boolean" ? v : field.default;
    case "color":
      return typeof v === "string" && HEX.test(v)
        ? v.toLowerCase()
        : v === null
          ? null
          : field.default;
  }
}

/** Alle Felder einer Beschreibung prüfen; unbekannte Schlüssel fallen weg */
export function resolveSettings<S extends Fields>(fields: S, raw: unknown): SettingsOf<S> {
  const source = (raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {}) as Record<
    string,
    unknown
  >;
  const out: Record<string, unknown> = {};
  for (const [key, field] of Object.entries(fields)) {
    out[key] = resolveField(field, Object.hasOwn(source, key) ? source[key] : undefined);
  }
  return out as SettingsOf<S>;
}

/** Standardwerte aller Felder */
export const defaultSettings = <S extends Fields>(fields: S): SettingsOf<S> =>
  resolveSettings(fields, {});
