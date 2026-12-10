"use client";

import { Plus } from "lucide-react";
import { SECTION_GROUPS, SECTION_TYPES, type Place, type SectionType } from "@wawisys/db/sections";

const types = Object.values(SECTION_TYPES);

/** „Abschnitt hinzufügen“: Auswahl nach Gruppen, mit kurzer Beschreibung */
export function AddSection({
  place,
  disabled,
  onAdd,
}: {
  place: Place;
  disabled: boolean;
  onAdd: (type: SectionType) => void;
}) {
  return (
    <details className="group">
      <summary
        aria-disabled={disabled}
        className="flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-control px-3 text-sm font-medium text-brand hover:bg-bg aria-disabled:pointer-events-none aria-disabled:opacity-40"
      >
        <Plus aria-hidden className="size-4" />
        Abschnitt hinzufügen
      </summary>
      <div className="mt-2 space-y-3 rounded-card border border-border p-2">
        {Object.entries(SECTION_GROUPS).map(([group, groupLabel]) => {
          const inGroup = types.filter((t) => t.group === group && t.places.includes(place));
          if (inGroup.length === 0) return null;
          return (
            <div key={group}>
              <p className="px-2 text-xs font-medium uppercase tracking-wide text-muted">
                {groupLabel}
              </p>
              <ul>
                {inGroup.map((def) => (
                  <li key={def.type}>
                    <button
                      type="button"
                      onClick={(e) => {
                        onAdd(def.type);
                        e.currentTarget.closest("details")?.removeAttribute("open");
                      }}
                      className="block min-h-11 w-full rounded-control px-2 py-2 text-left hover:bg-bg"
                    >
                      <span className="block text-sm font-medium">{def.label}</span>
                      <span className="block text-xs text-muted">{def.description}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          );
        })}
      </div>
    </details>
  );
}
