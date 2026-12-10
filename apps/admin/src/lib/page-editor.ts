import { TEMPLATE_COLORS } from "@wawisys/db/theme";
import {
  newSection,
  resolveSection,
  SECTION_TYPES,
  TEMPLATE_LIMITS,
  type BlockInstance,
  type SectionDef,
  type SectionInstance,
  type SectionType,
} from "@wawisys/db/sections";

/*
 * Seiten-Editor (Phase W): reine Funktionen auf der Abschnittsliste. Jede gibt eine neue Liste
 * zurück (Rückgängig/Wiederholen hält einfach alte Stände). Geprüft wird beim Speichern auf dem
 * Server noch einmal (resolveTemplate) – hier geht es um Bedienung, nicht um Sicherheit.
 */

export type Sections = SectionInstance[];
export type Selection = { section: string; block?: string } | null;

/** Startfarbe, wenn ein Farbfeld von „aus dem Design“ auf „eigene“ umgeschaltet wird */
export const COLOR_START = TEMPLATE_COLORS.card;

const randomPart = () => Math.random().toString(36).slice(2, 8);

/** Neue, in der Liste eindeutige ID („hero-k3x9q2“) */
export function newId(type: string, used: Iterable<string>): string {
  const taken = new Set(used);
  let id = `${type}-${randomPart()}`.slice(0, 32);
  while (taken.has(id)) id = `${type}-${randomPart()}`.slice(0, 32);
  return id;
}

const allIds = (sections: Sections) => sections.map((s) => s.id);
const defOf = (section: SectionInstance): SectionDef => SECTION_TYPES[section.type];

export const canAddSection = (sections: Sections) => sections.length < TEMPLATE_LIMITS.sections;

export const canAddBlock = (section: SectionInstance) =>
  section.blocks.length < Math.min(defOf(section).maxBlocks, TEMPLATE_LIMITS.blocks);

function moveItem<T>(list: T[], from: number, to: number): T[] {
  if (from < 0 || from >= list.length || to < 0 || to >= list.length || from === to) return list;
  const next = [...list];
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item!);
  return next;
}

const mapSection = (sections: Sections, id: string, fn: (s: SectionInstance) => SectionInstance) =>
  sections.map((s) => (s.id === id ? fn(s) : s));

/** Abschnitt hinter `after` einfügen (sonst ans Ende) */
export function addSection(sections: Sections, type: SectionType, after?: string): Sections {
  if (!canAddSection(sections)) return sections;
  const section = newSection(type, newId(type, allIds(sections)));
  const index = after ? sections.findIndex((s) => s.id === after) : -1;
  const next = [...sections];
  next.splice(index < 0 ? next.length : index + 1, 0, section);
  return next;
}

export function moveSection(sections: Sections, id: string, to: number): Sections {
  return moveItem(
    sections,
    sections.findIndex((s) => s.id === id),
    to,
  );
}

export function duplicateSection(sections: Sections, id: string): Sections {
  const index = sections.findIndex((s) => s.id === id);
  const source = sections[index];
  if (!source || !canAddSection(sections)) return sections;
  const copy = resolveSection(
    { ...structuredClone(source), id: newId(source.type, allIds(sections)) },
    new Set(allIds(sections)),
  )!;
  const next = [...sections];
  next.splice(index + 1, 0, copy);
  return next;
}

export const removeSection = (sections: Sections, id: string): Sections =>
  sections.filter((s) => s.id !== id);

export const toggleSection = (sections: Sections, id: string): Sections =>
  mapSection(sections, id, (s) => ({ ...s, visible: !s.visible }));

export const setSectionSetting = (
  sections: Sections,
  id: string,
  key: string,
  value: unknown,
): Sections =>
  mapSection(sections, id, (s) => ({ ...s, settings: { ...s.settings, [key]: value } }));

const mapBlocks = (
  sections: Sections,
  sectionId: string,
  fn: (blocks: BlockInstance[], section: SectionInstance) => BlockInstance[],
) => mapSection(sections, sectionId, (s) => ({ ...s, blocks: fn(s.blocks, s) }));

export function addBlock(sections: Sections, sectionId: string, type: string): Sections {
  return mapBlocks(sections, sectionId, (blocks, section) => {
    const def = defOf(section).blocks[type];
    if (!def || !canAddBlock(section)) return blocks;
    // Standardwerte über die Prüfung des Abschnitts
    const filled = resolveSection({ ...section, blocks: [{ type }] })!.blocks[0]!;
    return [
      ...blocks,
      {
        ...filled,
        id: newId(
          type,
          blocks.map((b) => b.id),
        ),
      },
    ];
  });
}

export function moveBlock(sections: Sections, sectionId: string, blockId: string, to: number) {
  return mapBlocks(sections, sectionId, (blocks) =>
    moveItem(
      blocks,
      blocks.findIndex((b) => b.id === blockId),
      to,
    ),
  );
}

export function duplicateBlock(sections: Sections, sectionId: string, blockId: string) {
  return mapBlocks(sections, sectionId, (blocks, section) => {
    const index = blocks.findIndex((b) => b.id === blockId);
    const source = blocks[index];
    if (!source || !canAddBlock(section)) return blocks;
    const next = [...blocks];
    next.splice(index + 1, 0, {
      ...structuredClone(source),
      id: newId(
        source.type,
        blocks.map((b) => b.id),
      ),
    });
    return next;
  });
}

export const removeBlock = (sections: Sections, sectionId: string, blockId: string) =>
  mapBlocks(sections, sectionId, (blocks) => blocks.filter((b) => b.id !== blockId));

export const toggleBlock = (sections: Sections, sectionId: string, blockId: string) =>
  mapBlocks(sections, sectionId, (blocks) =>
    blocks.map((b) => (b.id === blockId ? { ...b, visible: !b.visible } : b)),
  );

export const setBlockSetting = (
  sections: Sections,
  sectionId: string,
  blockId: string,
  key: string,
  value: unknown,
) =>
  mapBlocks(sections, sectionId, (blocks) =>
    blocks.map((b) => (b.id === blockId ? { ...b, settings: { ...b.settings, [key]: value } } : b)),
  );

/** Kurztext für den Baum: erstes ausgefülltes Textfeld */
export function summary(settings: Record<string, unknown>): string {
  for (const value of Object.values(settings)) {
    if (
      typeof value === "string" &&
      value.trim() &&
      !value.startsWith("/") &&
      !value.startsWith("#")
    )
      return value.trim().slice(0, 40);
  }
  return "";
}

/** Rückgängig/Wiederholen: höchstens so viele Schritte */
export const HISTORY_LIMIT = 50;

export interface History {
  past: Sections[];
  present: Sections;
  future: Sections[];
}

export const record = (h: History, next: Sections): History =>
  next === h.present
    ? h
    : { past: [...h.past, h.present].slice(-HISTORY_LIMIT), present: next, future: [] };

export const undo = (h: History): History => {
  const previous = h.past.at(-1);
  return previous
    ? { past: h.past.slice(0, -1), present: previous, future: [h.present, ...h.future] }
    : h;
};

export const redo = (h: History): History => {
  const [next, ...rest] = h.future;
  return next ? { past: [...h.past, h.present], present: next, future: rest } : h;
};
