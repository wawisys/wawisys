import { z } from "zod";
import {
  isSectionType,
  resolveTemplate,
  SECTION_TYPES,
  templateImages,
  TEMPLATE_LIMITS,
  type Fields,
  type ImageValue,
  type SectionDef,
  type Place,
  type SectionInstance,
} from "@wawisys/db/sections";

/*
 * Eingabe des Seiten-Editors (Phase W) prüfen: Form mit Zod, Inhalt mit der Registry
 * (resolveTemplate). Bilder nur aus dem Theme-Ordner der eigenen Firma – ein Pfad aus fremdem
 * Speicher würde sonst über den eigenen Shop ausgeliefert.
 */

/** Feste Vorlagen im Editor; Ort bestimmt, welche Abschnitte dort stehen dürfen */
export const FIXED_TARGETS = ["home", "header", "footer", "product", "category"] as const;
export type FixedTarget = (typeof FIXED_TARGETS)[number];
export const TARGET_PLACE: Record<FixedTarget, Place> = {
  home: "main",
  header: "header",
  footer: "footer",
  product: "main",
  category: "main",
};

/** Namen der festen Vorlagen (Editor und Claude) */
export const TARGET_LABELS: Record<FixedTarget, string> = {
  home: "Startseite",
  header: "Kopfbereich (über der Kopfzeile, alle Seiten)",
  footer: "Fußbereich (über der Fußzeile, alle Seiten)",
  product: "Produktseiten (unter dem Artikel)",
  category: "Kategorieseiten (unter der Liste)",
};

export const pageSaveSchema = z.object({
  /** Vorlage (Startseite, Gruppen, Seitentypen) oder die ID einer Inhaltsseite (Landingpage) */
  target: z.union([z.enum(FIXED_TARGETS), z.uuid()]),
  sections: z
    .array(z.unknown())
    .max(TEMPLATE_LIMITS.sections, `Höchstens ${TEMPLATE_LIMITS.sections} Abschnitte je Seite.`),
  /** Stand des Entwurfs, den der Editor kennt („“ = es gab keinen) */
  stamp: z.string().max(40),
});

export type PageSaveInput = z.infer<typeof pageSaveSchema>;

export function checkTemplate(
  raw: unknown[],
  imageDir: string,
  place: Place = "main",
): { ok: true; sections: SectionInstance[] } | { ok: false; error: string } {
  const sections = resolveTemplate(raw, place) ?? [];
  const foreign = templateImages(sections).find((i) => !i.basePath.startsWith(`${imageDir}/`));
  if (foreign) return { ok: false, error: "Bilder bitte über „Bild wählen“ einfügen." };
  return { ok: true, sections };
}

/** Stand aus dem Editor → Datum für die Konfliktprüfung (null = es gab keinen Entwurf) */
export function stampDate(stamp: string): Date | null {
  const date = new Date(stamp);
  return stamp && !Number.isNaN(date.getTime()) ? date : null;
}

/**
 * Bilder per Kennung (Claude, MCP): In Bildfeldern darf statt eines Bildes die Kennung aus
 * wawisys_design_images stehen; pick holt bzw. kopiert das Bild. Unbekannte Kennung → Fehler,
 * damit Claude nicht still ein leeres Bild bekommt. Alles andere bleibt, wie es ist.
 */
export async function resolveImageIds(
  raw: unknown[],
  pick: (id: string) => Promise<ImageValue | null>,
): Promise<{ ok: true; sections: unknown[] } | { ok: false; error: string }> {
  const cache = new Map<string, ImageValue | null>();
  let unknown: string | null = null;
  const settings = async (fields: Fields | undefined, value: unknown) => {
    if (!fields || !value || typeof value !== "object" || Array.isArray(value)) return value;
    const out: Record<string, unknown> = { ...(value as Record<string, unknown>) };
    for (const [key, field] of Object.entries(fields)) {
      const v = out[key];
      if (field.kind !== "image" || typeof v !== "string") continue;
      if (!cache.has(v)) cache.set(v, await pick(v));
      const image = cache.get(v) ?? null;
      if (!image) unknown ??= v;
      out[key] = image;
    }
    return out;
  };
  const sections: unknown[] = [];
  for (const entry of raw) {
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) {
      sections.push(entry);
      continue;
    }
    const s = entry as Record<string, unknown>;
    const def: SectionDef | null =
      typeof s.type === "string" && isSectionType(s.type) ? SECTION_TYPES[s.type] : null;
    if (!def) {
      sections.push(entry);
      continue;
    }
    const blocks = Array.isArray(s.blocks)
      ? await Promise.all(
          s.blocks.map(async (b: unknown) => {
            if (!b || typeof b !== "object") return b;
            const block = b as Record<string, unknown>;
            const blockDef =
              typeof block.type === "string" && Object.hasOwn(def.blocks, block.type)
                ? def.blocks[block.type]
                : undefined;
            return { ...block, settings: await settings(blockDef?.settings, block.settings) };
          }),
        )
      : s.blocks;
    sections.push({ ...s, settings: await settings(def.settings, s.settings), blocks });
  }
  if (unknown)
    return {
      ok: false,
      error: `Unbekanntes Bild „${unknown}“ – Kennungen aus wawisys_design_images.`,
    };
  return { ok: true, sections };
}
