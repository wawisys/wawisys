"use client";

import { useState } from "react";
import { ChevronDown, ChevronRight, GripVertical, Plus } from "lucide-react";
import { SECTION_TYPES, type Place, type SectionDef } from "@wawisys/db/sections";
import {
  addBlock,
  addSection,
  canAddBlock,
  canAddSection,
  duplicateBlock,
  duplicateSection,
  moveBlock,
  moveSection,
  removeBlock,
  removeSection,
  summary,
  toggleBlock,
  toggleSection,
  type Sections,
  type Selection,
} from "@/lib/page-editor";
import { AddSection } from "./add-section";
import { RowActions } from "./row-actions";

const ROW = "flex items-center gap-1 rounded-control";
const PICK =
  "flex min-h-11 min-w-0 flex-1 items-center gap-2 rounded-control px-2 text-left text-sm hover:bg-bg";

/** Aufbau der Seite: Abschnitte, darunter die Blöcke des gewählten Abschnitts */
export function SectionTree({
  title,
  place,
  sections,
  selection,
  onSelect,
  change,
}: {
  title: string;
  place: Place;
  sections: Sections;
  selection: Selection;
  onSelect: (selection: Selection) => void;
  change: (fn: (s: Sections) => Sections) => void;
}) {
  const [dragging, setDragging] = useState<string | null>(null);

  return (
    <nav aria-label={`Aufbau: ${title}`} className="space-y-1">
      <h2 className="truncate px-2 pb-1 font-medium">{title}</h2>
      <ol className="space-y-1">
        {sections.map((section, index) => {
          const def: SectionDef = SECTION_TYPES[section.type];
          const open = selection?.section === section.id;
          const active = open && !selection?.block;
          const text = summary(section.settings);
          return (
            <li
              key={section.id}
              draggable
              onDragStart={() => setDragging(section.id)}
              onDragEnd={() => setDragging(null)}
              onDragOver={(e) => dragging && e.preventDefault()}
              onDrop={() => {
                if (dragging) change((s) => moveSection(s, dragging, index));
                setDragging(null);
              }}
              className={dragging === section.id ? "opacity-50" : undefined}
            >
              <div className={`${ROW} ${active ? "bg-bg" : ""}`}>
                <GripVertical
                  aria-hidden
                  className="hidden size-4 shrink-0 cursor-grab text-muted lg:block"
                />
                <button
                  type="button"
                  onClick={() => onSelect(open && active ? null : { section: section.id })}
                  aria-current={active ? "true" : undefined}
                  className={`${PICK} ${section.visible ? "" : "text-muted line-through"}`}
                >
                  {def.maxBlocks > 0 ? (
                    open ? (
                      <ChevronDown aria-hidden className="size-4 shrink-0" />
                    ) : (
                      <ChevronRight aria-hidden className="size-4 shrink-0" />
                    )
                  ) : null}
                  <span className="truncate">
                    {def.label}
                    {text ? <span className="text-muted"> · {text}</span> : null}
                  </span>
                </button>
                <RowActions
                  label={def.label}
                  visible={section.visible}
                  first={index === 0}
                  last={index === sections.length - 1}
                  canDuplicate={canAddSection(sections)}
                  onMove={(by) => change((s) => moveSection(s, section.id, index + by))}
                  onDuplicate={() => change((s) => duplicateSection(s, section.id))}
                  onToggle={() => change((s) => toggleSection(s, section.id))}
                  onRemove={() => {
                    change((s) => removeSection(s, section.id));
                    if (open) onSelect(null);
                  }}
                />
              </div>
              {open && def.maxBlocks > 0 ? (
                <ol className="ml-6 space-y-1 border-l border-border pl-2">
                  {section.blocks.map((block, bi) => {
                    const label = def.blocks[block.type]?.label ?? block.type;
                    const btext = summary(block.settings);
                    return (
                      <li
                        key={block.id}
                        className={`${ROW} ${selection?.block === block.id ? "bg-bg" : ""}`}
                      >
                        <button
                          type="button"
                          onClick={() => onSelect({ section: section.id, block: block.id })}
                          className={`${PICK} ${block.visible ? "" : "text-muted line-through"}`}
                        >
                          <span className="truncate">{btext || label}</span>
                        </button>
                        <RowActions
                          label={btext || label}
                          visible={block.visible}
                          first={bi === 0}
                          last={bi === section.blocks.length - 1}
                          canDuplicate={canAddBlock(section)}
                          onMove={(by) =>
                            change((s) => moveBlock(s, section.id, block.id, bi + by))
                          }
                          onDuplicate={() => change((s) => duplicateBlock(s, section.id, block.id))}
                          onToggle={() => change((s) => toggleBlock(s, section.id, block.id))}
                          onRemove={() => {
                            change((s) => removeBlock(s, section.id, block.id));
                            onSelect({ section: section.id });
                          }}
                        />
                      </li>
                    );
                  })}
                  {Object.entries(def.blocks).map(([type, blockDef]) => (
                    <li key={type}>
                      <button
                        type="button"
                        disabled={!canAddBlock(section)}
                        onClick={() => change((s) => addBlock(s, section.id, type))}
                        className="flex min-h-11 items-center gap-2 rounded-control px-2 text-sm text-brand hover:bg-bg disabled:opacity-40"
                      >
                        <Plus aria-hidden className="size-4" />
                        {blockDef.label} hinzufügen
                      </button>
                    </li>
                  ))}
                </ol>
              ) : null}
            </li>
          );
        })}
      </ol>
      <AddSection
        place={place}
        disabled={!canAddSection(sections)}
        onAdd={(type) => {
          const next = addSection(sections, type, selection?.section);
          const added = next.find((x) => !sections.includes(x));
          change(() => next);
          if (added) onSelect({ section: added.id });
        }}
      />
    </nav>
  );
}
