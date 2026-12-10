"use client";

import { ArrowLeft } from "lucide-react";
import { SECTION_TYPES, type SectionDef, type SectionInstance } from "@wawisys/db/sections";
import { FieldInput } from "./field-input";

/** Einstellungen des gewählten Abschnitts oder Blocks – das Formular kommt aus der Registry */
export function SettingsPanel({
  section,
  blockId,
  onSection,
  onBlock,
  onClose,
}: {
  section: SectionInstance;
  blockId: string | undefined;
  onSection: (key: string, value: unknown) => void;
  onBlock: (blockId: string, key: string, value: unknown) => void;
  onClose: () => void;
}) {
  const def: SectionDef = SECTION_TYPES[section.type];
  const block = blockId ? section.blocks.find((b) => b.id === blockId) : undefined;
  const blockDef = block ? def.blocks[block.type] : undefined;
  const fields = blockDef ? blockDef.settings : def.settings;
  const settings = block ? block.settings : section.settings;
  const title = blockDef ? `${def.label} · ${blockDef.label}` : def.label;
  const entries = Object.entries(fields);

  return (
    <section aria-label={`Einstellungen: ${title}`} className="space-y-4">
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={onClose}
          aria-label="Zurück zum Aufbau"
          className="grid size-11 place-items-center rounded-control text-muted hover:bg-bg lg:hidden"
        >
          <ArrowLeft aria-hidden className="size-5" />
        </button>
        <h2 className="font-medium">{title}</h2>
      </div>
      {!blockDef ? <p className="text-sm text-muted">{def.description}</p> : null}
      {entries.length === 0 ? (
        <p className="text-sm text-muted">
          {def.maxBlocks > 0
            ? "Dieser Abschnitt hat keine eigenen Einstellungen – Inhalte kommen aus seinen Blöcken."
            : "Dieser Abschnitt hat keine Einstellungen."}
        </p>
      ) : (
        entries.map(([key, field]) => (
          <FieldInput
            key={`${section.id}-${block?.id ?? ""}-${key}`}
            id={`f-${section.id}-${block?.id ?? "s"}-${key}`}
            field={field}
            value={settings[key]}
            onChange={(value) => (block ? onBlock(block.id, key, value) : onSection(key, value))}
          />
        ))
      )}
    </section>
  );
}
