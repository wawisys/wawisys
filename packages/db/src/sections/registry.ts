/*
 * Abschnitte und Blöcke (Phase W): Beschreibung ohne React. Admin (Formular), Shop (Darstellung),
 * MCP und die Prüfung beim Speichern lesen dieselbe Beschreibung. Ein Abschnitt, der hier nicht
 * steht, kann weder gewählt noch gezeigt werden.
 */

import type { Fields } from "./fields.js";

export interface BlockDef<S extends Fields = Fields> {
  label: string;
  settings: S;
}

export interface SectionDef<
  T extends string = string,
  S extends Fields = Fields,
  B extends Record<string, BlockDef> = Record<string, BlockDef>,
> {
  /** Schlüssel im Code, englisch, kebab-case */
  type: T;
  /** Name im Editor */
  label: string;
  /** Gruppe in der Auswahl „Abschnitt hinzufügen“ */
  group: SectionGroup;
  description: string;
  settings: S;
  blocks: B;
  /** Höchstzahl Blöcke (0 = keine Blöcke) */
  maxBlocks: number;
  /** Volle Breite statt im Inhaltsbereich */
  wide: boolean;
  /** Kann Bilder zeigen – der erste solche Abschnitt einer Seite lädt sie sofort (LCP) */
  media: boolean;
  /** Blöcke, mit denen der Abschnitt beim Hinzufügen startet */
  presetBlocks?: { type: string; settings?: Record<string, unknown> }[];
  /** Wo der Abschnitt stehen darf (Standard: Seiten und Fußbereich) */
  places: Place[];
}

/**
 * Orte für Abschnitte: Inhalt einer Seite (Startseite, Landingpage, unter Produkt- und
 * Kategorieseiten), Kopfbereich über der Kopfzeile, Fußbereich über der Fußzeile. Kopf- und
 * Fußzeile selbst bleiben fest (Pflichtlinks, Warenkorb).
 */
export const PLACES = ["main", "header", "footer"] as const;
export type Place = (typeof PLACES)[number];
const DEFAULT_PLACES: Place[] = ["main", "footer"];

export const SECTION_GROUPS = {
  banner: "Banner",
  produkte: "Produkte",
  inhalt: "Text und Bild",
  vertrauen: "Vertrauen",
} as const;
export type SectionGroup = keyof typeof SECTION_GROUPS;

export const defineSection = <
  T extends string,
  S extends Fields,
  B extends Record<string, BlockDef> = Record<never, BlockDef>,
>(
  def: Omit<SectionDef<T, S, B>, "blocks" | "maxBlocks" | "presetBlocks" | "places"> & {
    places?: Place[];
    blocks?: B;
    maxBlocks?: number;
    presetBlocks?: { type: keyof B & string; settings?: Record<string, unknown> }[];
  },
): SectionDef<T, S, B> => ({
  ...def,
  places: def.places ?? DEFAULT_PLACES,
  blocks: def.blocks ?? ({} as B),
  maxBlocks: def.blocks ? (def.maxBlocks ?? 50) : 0,
});

export const defineBlock = <S extends Fields>(def: BlockDef<S>): BlockDef<S> => def;
