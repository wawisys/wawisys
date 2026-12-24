import {
  DesignError,
  ensureReadable,
  getDesign,
  saveDraft,
  themeDiff,
  themeProblems,
  withTenant,
  type ImportReport,
  type ShopTheme,
} from "@wawisys/db";
import { db } from "./db";
import { mapTokens } from "./design-import";
import { applyThemeInput } from "./theme-input";

/*
 * Entwurf übernehmen (Sprint G5): Tokens zuordnen, eigene Angaben (Claude) darüberlegen, zu
 * schwache Farben behutsam lesbar machen, als Entwurf speichern – mit Bericht im Verlauf.
 * Veröffentlicht wird wie immer im Admin. Nur in den Tarifen Shop und Team; das prüfen die
 * Aufrufer (Claude-Werkzeug, Admin-Aktion).
 */

export class ImportError extends Error {}

/** Lesbare Namen der Felder für den Bericht; sonst der Pfad */
const LABELS: Record<string, string> = {
  brandColor: "Hauptfarbe",
  surfaceColor: "Flächenfarbe",
  fontPair: "Schriftpaar",
  homeLayout: "Startseite",
  productLayout: "Produktseite",
  reviewBadge: "Bewertungs-Siegel",
  radius: "Ecken",
  spacing: "Abstände",
  heroTitle: "Banner-Überschrift",
  heroText: "Banner-Text",
  heroCta: "Banner-Knopf",
  "advanced.headingFont": "Überschriften",
  "advanced.bodyFont": "Text",
  "advanced.typeScale": "Schriftgröße",
  "advanced.headingWeight": "Überschriften: Stärke",
  "advanced.headingTracking": "Überschriften: Laufweite",
  "advanced.headingUppercase": "Überschriften in Großbuchstaben",
  "advanced.button.style": "Knöpfe",
  "advanced.button.shadow": "Knöpfe mit Schatten",
  "advanced.button.uppercase": "Knopftext in Großbuchstaben",
  "advanced.card.border": "Karten mit Rahmen",
  "advanced.card.shadow": "Karten: Schatten",
  "advanced.tileAspect": "Artikelbilder",
  "advanced.header.logo": "Logo",
  "advanced.header.transparent": "Kopfzeile durchsichtig",
  "advanced.hero.height": "Banner-Höhe",
  "advanced.hero.overlay": "Banner-Abdunklung",
  "advanced.hero.align": "Bannertext",
  "advanced.spacingScale": "Abstände stufenlos",
  "advanced.colors.background": "Hintergrund",
  "advanced.colors.card": "Karten und Flächen",
  "advanced.colors.text": "Text",
  "advanced.colors.muted": "Nebentext",
  "advanced.colors.border": "Linien",
  "advanced.colors.header": "Kopfzeile",
  "advanced.colors.footer": "Fußzeile",
};

/** Angegebene Felder als „Logo: mitte“ – Listen (Abschnitte, Vorteile) zusammengefasst */
function describeInput(raw: unknown, prefix = ""): string[] {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return [];
  return Object.entries(raw as Record<string, unknown>).flatMap(([key, value]) => {
    const path = prefix ? `${prefix}.${key}` : key;
    if (value && typeof value === "object" && !Array.isArray(value)) {
      return describeInput(value, path);
    }
    const label = LABELS[path] ?? path;
    if (Array.isArray(value)) return [`${label}: ${value.length} Einträge`];
    if (typeof value === "boolean") return [`${label}: ${value ? "ja" : "nein"}`];
    return [`${label}: ${value === null ? "Standard" : String(value)}`];
  });
}

export async function importDesign(input: {
  tenantId: string;
  source: string;
  /** W3C Design Tokens (z. B. Figma-Variablen-Export) */
  tokens?: unknown;
  /** Felder wie bei wawisys_design_draft – überschreiben, was die Tokens ergeben */
  theme?: unknown;
  /** Was Claude nicht übernehmen konnte („Kopfzeile mit zwei Menüzeilen“) */
  notes?: string[];
  /** Was außerhalb des Themes schon übernommen ist (z. B. das Logo beim Umzug, U1) */
  applied?: string[];
  by: { claude: true } | { claude: false; name: string };
}): Promise<{ report: ImportReport; changes: string[]; theme: ShopTheme }> {
  const design = await withTenant(db, input.tenantId, (tx) => getDesign(tx));
  if (!design) throw new ImportError("Diese Firma hat noch keinen Shop.");
  const base = design.draft ?? design.live;

  const mapped =
    input.tokens === undefined
      ? { input: {}, report: { applied: [], adjusted: [], unsupported: [] } }
      : mapTokens(input.tokens);
  const fromTokens = applyThemeInput(base, mapped.input);
  if (!fromTokens.ok) {
    throw new ImportError(
      `Tokens nicht übernehmbar: ${Object.values(fromTokens.fieldErrors).join(" ")}`,
    );
  }
  let theme = fromTokens.theme;
  const applied = [...(input.applied ?? []), ...mapped.report.applied];
  if (input.theme !== undefined) {
    const own = applyThemeInput(theme, input.theme);
    if (!own.ok) {
      throw new ImportError(
        Object.entries(own.fieldErrors)
          .map(([field, message]) => `${field}: ${message}`)
          .join(" "),
      );
    }
    applied.push(...describeInput(input.theme).map((line) => `${line} (angegeben)`));
    theme = own.theme;
  }

  const readable = ensureReadable(theme);
  theme = readable.theme;
  const remaining = themeProblems(theme);
  const report: ImportReport = {
    source: input.source.trim().slice(0, 120) || "Entwurf",
    applied,
    adjusted: [...mapped.report.adjusted, ...readable.adjusted],
    unsupported: [
      ...mapped.report.unsupported,
      ...(input.notes ?? []).map((n) => n.trim().slice(0, 200)).filter(Boolean),
      ...remaining.map((p) => p.message),
    ].slice(0, 40),
  };
  if (remaining.length > 0) {
    throw new ImportError(
      `Nicht lesbar zu bekommen: ${remaining.map((p) => p.message).join(" ")} Bitte andere Farben wählen.`,
    );
  }

  try {
    const saved = await withTenant(db, input.tenantId, (tx) =>
      saveDraft(tx, design.shopId, theme, {
        ...(input.by.claude ? { byClaude: true } : { by: input.by.name }),
        note: `Übernommen aus ${report.source}`,
        report,
      }),
    );
    return { report, changes: themeDiff(design.live, saved), theme: saved };
  } catch (error) {
    if (error instanceof DesignError) throw new ImportError(error.message);
    throw error;
  }
}
