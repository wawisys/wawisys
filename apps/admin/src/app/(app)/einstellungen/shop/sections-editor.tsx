"use client";

import { useState } from "react";
import { ArrowDown, ArrowUp } from "lucide-react";
import { SECTIONS, type ShopTheme } from "@wawisys/db/theme";

/**
 * Reihenfolge und Sichtbarkeit der Abschnitte der Startseite. Pfeile statt Ziehen: geht mit
 * Daumen und Tastatur gleich gut. Der Stand geht als JSON im Feld „sections“ mit.
 */
export function SectionsEditor({ initial }: { initial: ShopTheme["sections"] }) {
  const [sections, setSections] = useState(initial);
  const move = (index: number, by: -1 | 1) =>
    setSections((list) => {
      const next = [...list];
      const [item] = next.splice(index, 1);
      next.splice(index + by, 0, item!);
      return next;
    });
  const toggle = (index: number) =>
    setSections((list) => list.map((s, i) => (i === index ? { ...s, visible: !s.visible } : s)));

  return (
    <fieldset className="space-y-2">
      <legend className="text-sm font-medium">Abschnitte der Startseite</legend>
      <input type="hidden" name="sections" value={JSON.stringify(sections)} />
      <ol className="divide-y divide-border rounded-control border border-border">
        {sections.map((section, index) => (
          <li key={section.id} className="flex items-center gap-2 px-3 py-1">
            <label className="flex min-h-11 flex-1 cursor-pointer items-center gap-3 text-sm">
              <input
                type="checkbox"
                checked={section.visible}
                onChange={() => toggle(index)}
                className="size-4 accent-brand"
              />
              <span className={section.visible ? "" : "text-muted line-through"}>
                {SECTIONS[section.id]}
              </span>
            </label>
            <button
              type="button"
              onClick={() => move(index, -1)}
              disabled={index === 0}
              aria-label={`${SECTIONS[section.id]} nach oben`}
              className="grid size-11 place-items-center rounded-control text-muted hover:bg-bg disabled:opacity-30"
            >
              <ArrowUp aria-hidden className="size-4" />
            </button>
            <button
              type="button"
              onClick={() => move(index, 1)}
              disabled={index === sections.length - 1}
              aria-label={`${SECTIONS[section.id]} nach unten`}
              className="grid size-11 place-items-center rounded-control text-muted hover:bg-bg disabled:opacity-30"
            >
              <ArrowDown aria-hidden className="size-4" />
            </button>
          </li>
        ))}
      </ol>
    </fieldset>
  );
}
