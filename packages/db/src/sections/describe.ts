/*
 * Registry als einfache Daten (Phase W, W5): für Claude (MCP) und Dokumentation. Enthält nur, was
 * schon in den Beschreibungen steht – Felder mit Art, Grenzen und Standardwert.
 */

import type { Field, Fields } from "./fields.js";
import { SECTION_GROUPS } from "./registry.js";
import { SECTION_TYPES } from "./types.js";

export type FieldDescription = { key: string } & Field;

const fields = (f: Fields): FieldDescription[] =>
  Object.entries(f).map(([key, field]) => ({ key, ...field }));

export function describeSections() {
  return Object.values(SECTION_TYPES).map((def) => ({
    type: def.type,
    label: def.label,
    group: SECTION_GROUPS[def.group],
    description: def.description,
    places: def.places,
    settings: fields(def.settings),
    blocks: Object.entries(def.blocks).map(([type, block]) => ({
      type,
      label: block.label,
      settings: fields(block.settings),
    })),
    max_blocks: def.maxBlocks,
  }));
}
