/*
 * Vorlagen (Phase W): Abschnittslisten mit Blöcken, gespeichert im Theme-JSON. resolveTemplate
 * macht aus beliebigem JSON eine gültige Liste – unbekannte Abschnitte, Blöcke und Felder fallen
 * weg, fehlende Werte bekommen den Standard. So zerlegt kein Update eine gespeicherte Seite.
 */

import { resolveSettings, type Fields, type ImageValue, type SettingsOf } from "./fields.js";
import type { Place, SectionDef } from "./registry.js";
import { SECTION_TYPES, type SectionType } from "./types.js";

export interface BlockInstance {
  id: string;
  type: string;
  visible: boolean;
  settings: Record<string, unknown>;
}

export interface SectionInstance<T extends SectionType = SectionType> {
  id: string;
  type: T;
  visible: boolean;
  settings: Record<string, unknown>;
  blocks: BlockInstance[];
}

export const TEMPLATE_LIMITS = { sections: 40, blocks: 50 } as const;

const ID = /^[a-z0-9-]{1,32}$/;

const record = (v: unknown): Record<string, unknown> =>
  v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {};

/** IDs eindeutig halten: ungültige oder doppelte bekommen „<typ>-<n>“ */
function uniqueId(raw: unknown, type: string, used: Set<string>): string {
  let id = typeof raw === "string" && ID.test(raw) && !used.has(raw) ? raw : "";
  for (let n = 1; !id; n++) {
    const candidate = `${type}-${n}`;
    if (!used.has(candidate)) id = candidate;
  }
  used.add(id);
  return id;
}

export const isSectionType = (type: unknown): type is SectionType =>
  typeof type === "string" && Object.hasOwn(SECTION_TYPES, type);

export function resolveSection(
  raw: unknown,
  used = new Set<string>(),
  place: Place = "main",
): SectionInstance | null {
  const r = record(raw);
  if (!isSectionType(r.type)) return null;
  const def: SectionDef = SECTION_TYPES[r.type];
  // Abschnitte nur an erlaubten Orten (kein Banner im Kopfbereich)
  if (!def.places.includes(place)) return null;
  const blockIds = new Set<string>();
  const blocks: BlockInstance[] = [];
  for (const b of Array.isArray(r.blocks) ? r.blocks : []) {
    if (blocks.length >= Math.min(def.maxBlocks, TEMPLATE_LIMITS.blocks)) break;
    const br = record(b);
    if (typeof br.type !== "string" || !Object.hasOwn(def.blocks, br.type)) continue;
    blocks.push({
      id: uniqueId(br.id, br.type, blockIds),
      type: br.type,
      visible: br.visible !== false,
      settings: resolveSettings(def.blocks[br.type]!.settings, br.settings),
    });
  }
  return {
    id: uniqueId(r.id, r.type, used),
    type: r.type,
    visible: r.visible !== false,
    settings: resolveSettings(def.settings, r.settings),
    blocks,
  };
}

/** null, wenn nichts gespeichert ist (dann gilt die abgeleitete Vorlage) */
export function resolveTemplate(raw: unknown, place: Place = "main"): SectionInstance[] | null {
  if (!Array.isArray(raw)) return null;
  const used = new Set<string>();
  const out: SectionInstance[] = [];
  for (const entry of raw) {
    if (out.length >= TEMPLATE_LIMITS.sections) break;
    const section = resolveSection(entry, used, place);
    if (section) out.push(section);
  }
  return out;
}

/** Neuer Abschnitt mit Standardwerten und Startblöcken */
export function newSection(type: SectionType, id: string): SectionInstance {
  const def: SectionDef = SECTION_TYPES[type];
  return resolveSection(
    {
      id,
      type,
      blocks: (def.presetBlocks ?? []).map((b, i) => ({ id: `${b.type}-${i + 1}`, ...b })),
    },
    new Set(),
    def.places[0],
  )!;
}

/** Einstellungen typisiert lesen – für die Darstellung eines bestimmten Abschnitts */
export const settingsOf = <D extends SectionDef>(
  _def: D,
  instance: { settings: Record<string, unknown> },
) => instance.settings as SettingsOf<D["settings"]>;

/** Sichtbare Blöcke eines Typs, typisiert */
export function blocksOf<D extends SectionDef, K extends keyof D["blocks"] & string>(
  _def: D,
  instance: SectionInstance,
  type: K,
) {
  return instance.blocks
    .filter((b) => b.visible && b.type === type)
    .map((b) => ({ id: b.id, settings: b.settings as SettingsOf<D["blocks"][K]["settings"]> }));
}

const imagesIn = (fields: Fields, settings: Record<string, unknown>): ImageValue[] =>
  Object.entries(fields)
    .filter(([key, field]) => field.kind === "image" && settings[key])
    .map(([key]) => settings[key] as ImageValue);

/** Alle Bilder einer Vorlage (Abschnitte und Blöcke) – damit keines gelöscht wird, das noch gilt */
export function templateImages(sections: SectionInstance[]): ImageValue[] {
  return sections.flatMap((section) => {
    const def: SectionDef = SECTION_TYPES[section.type];
    return [
      ...imagesIn(def.settings, section.settings),
      ...section.blocks.flatMap((b) => {
        const block = def.blocks[b.type];
        return block ? imagesIn(block.settings, b.settings) : [];
      }),
    ];
  });
}
