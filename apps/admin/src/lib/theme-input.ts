import { z } from "zod";
import { CUSTOM_CSS_MAX, sanitizeCustomCss } from "@wawisys/db/theme-css";
import {
  ADVANCED_COLORS,
  BUTTON_STYLES,
  CARD_SHADOWS,
  CUSTOM_FONT,
  FONTS,
  HEADING_WEIGHTS,
  HERO_HEIGHTS,
  HERO_OVERLAY_MAX,
  resolveAdvanced,
  SPACING_SCALE,
  TILE_ASPECTS,
  TRACKINGS,
  TYPE_SCALES,
  FONT_PAIRS,
  HOME_LAYOUTS,
  PRODUCT_LAYOUTS,
  REVIEW_BADGES,
  RADII,
  resolveTheme,
  SECTIONS,
  SPACINGS,
  THEME_LIMITS,
  type ShopTheme,
} from "@wawisys/db/theme";

/*
 * Eingaben fürs Shop-Design (Phase G): Admin-Formular und – ab Sprint G3 – die MCP-Werkzeuge
 * prüfen mit demselben Schema. Alle Felder optional, damit Claude auch nur die Farbe ändern kann;
 * fehlende Felder kommen aus dem Ausgangsdesign. Bilder wählt nur der Admin (Upload) bzw.
 * Claude aus vorhandenen (G3) – deshalb steht heroImage hier nicht.
 */

const keys = <T extends Record<string, unknown>>(o: T) =>
  Object.keys(o) as [keyof T & string, ...(keyof T & string)[]];
const color = z
  .string()
  .regex(/^#[0-9a-fA-F]{6}$/, "Farbe als #rrggbb.")
  .transform((v) => v.toLowerCase());
const text = (max: number) => z.string().trim().max(max, `Höchstens ${max} Zeichen.`);

/**
 * Theme v3 (Sprint G4) – nur in den Tarifen Shop und Team; das prüfen Formular-Aktion und
 * Claude-Werkzeug, bevor sie es anwenden. Farben: null = Standard des Templates.
 */
const fontChoice = z
  .union([z.enum(keys(FONTS)), z.literal(CUSTOM_FONT)], "Unbekannte Schrift.")
  .nullable();
export const advancedInputSchema = z
  .object({
    colors: z
      .object(
        Object.fromEntries(
          Object.keys(ADVANCED_COLORS).map((k) => [k, color.nullable()]),
        ) as Record<keyof typeof ADVANCED_COLORS, z.ZodNullable<typeof color>>,
      )
      .partial()
      .strict(),
    headingFont: fontChoice,
    bodyFont: fontChoice,
    typeScale: z.enum(keys(TYPE_SCALES), "Unbekannte Schriftgröße."),
    headingWeight: z.enum(keys(HEADING_WEIGHTS), "Unbekannte Strichstärke."),
    headingTracking: z.enum(keys(TRACKINGS), "Unbekannte Laufweite."),
    headingUppercase: z.boolean(),
    button: z
      .object({
        style: z.enum(keys(BUTTON_STYLES), "Unbekannter Knopf-Stil."),
        shadow: z.boolean(),
        uppercase: z.boolean(),
      })
      .partial()
      .strict(),
    card: z
      .object({ border: z.boolean(), shadow: z.enum(keys(CARD_SHADOWS), "Unbekannter Schatten.") })
      .partial()
      .strict(),
    tileAspect: z.enum(keys(TILE_ASPECTS), "Unbekanntes Bildformat."),
    header: z
      .object({ logo: z.enum(["links", "mitte"]), transparent: z.boolean() })
      .partial()
      .strict(),
    hero: z
      .object({
        height: z.enum(keys(HERO_HEIGHTS), "Unbekannte Banner-Höhe."),
        overlay: z.number().int().min(0).max(HERO_OVERLAY_MAX).nullable(),
        align: z.enum(["links", "mitte"]),
      })
      .partial()
      .strict(),
    spacingScale: z.number().min(SPACING_SCALE.min).max(SPACING_SCALE.max).nullable(),
    // Zusatz-CSS (G6): geprüft und kanonisch neu geschrieben, Fehler mit Regel und Grund
    customCss: z
      .string()
      .max(CUSTOM_CSS_MAX, `Höchstens ${CUSTOM_CSS_MAX / 1000} KB Zusatz-CSS.`)
      .transform((value, ctx) => {
        const result = sanitizeCustomCss(value);
        if (result.ok) return result.css;
        ctx.addIssue({ code: "custom", message: result.errors.join(" ") });
        return z.NEVER;
      }),
  })
  .partial()
  .strict();

export type AdvancedInput = z.infer<typeof advancedInputSchema>;

export const themeInputSchema = z
  .object({
    brandColor: color,
    surfaceColor: color,
    fontPair: z.enum(keys(FONT_PAIRS), "Unbekanntes Schriftpaar."),
    homeLayout: z.enum(keys(HOME_LAYOUTS), "Unbekanntes Layout der Startseite."),
    productLayout: z.enum(keys(PRODUCT_LAYOUTS), "Unbekanntes Layout der Produktseite."),
    reviewBadge: z.enum(keys(REVIEW_BADGES), "Unbekannte Stelle für das Bewertungs-Siegel."),
    sections: z
      .array(z.object({ id: z.enum(keys(SECTIONS)), visible: z.boolean() }))
      .refine(
        (list) => new Set(list.map((s) => s.id)).size === list.length,
        "Jeder Abschnitt darf nur einmal vorkommen.",
      ),
    radius: z.enum(keys(RADII), "Unbekannte Ecken."),
    spacing: z.enum(keys(SPACINGS), "Unbekannte Abstände."),
    heroTitle: text(THEME_LIMITS.heroTitle),
    heroText: text(THEME_LIMITS.heroText),
    heroCta: text(THEME_LIMITS.heroCta),
    usps: z.array(text(THEME_LIMITS.usp)).max(THEME_LIMITS.usps, "Höchstens drei Vorteile."),
    textBlock: z.object({
      title: text(THEME_LIMITS.textTitle),
      text: text(THEME_LIMITS.textBody),
    }),
    advanced: advancedInputSchema,
  })
  .partial()
  .strict();

export type ThemeInput = z.infer<typeof themeInputSchema>;

/**
 * Eingabe prüfen und auf ein Ausgangsdesign legen. Fehler als { Feld: Meldung } – Feldnamen wie
 * im Schema (bei Listen „usps.1“), damit Formular und Claude sie zuordnen können.
 */
export function applyThemeInput(
  base: ShopTheme,
  raw: unknown,
): { ok: true; theme: ShopTheme } | { ok: false; fieldErrors: Record<string, string> } {
  const parsed = themeInputSchema.safeParse(raw);
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of parsed.error.issues) {
      fieldErrors[issue.path.join(".") || "theme"] ??= issue.message;
    }
    return { ok: false, fieldErrors };
  }
  const input = parsed.data;
  const adv = input.advanced;
  if (adv && (adv.headingFont === CUSTOM_FONT || adv.bodyFont === CUSTOM_FONT)) {
    if (!base.advanced.customFont) {
      return {
        ok: false,
        fieldErrors: { "advanced.headingFont": "Erst eine eigene Schrift hochladen." },
      };
    }
  }
  const b = base.advanced;
  return {
    ok: true,
    theme: resolveTheme({
      ...base,
      ...input,
      usps: input.usps ? input.usps.filter(Boolean) : base.usps,
      // Teiländerung: nur die angegebenen Werte, auch innerhalb der Gruppen
      advanced: adv
        ? resolveAdvanced({
            ...b,
            ...adv,
            colors: { ...b.colors, ...adv.colors },
            button: { ...b.button, ...adv.button },
            card: { ...b.card, ...adv.card },
            header: { ...b.header, ...adv.header },
            hero: { ...b.hero, ...adv.hero },
          })
        : b,
    }),
  };
}
