"use client";

import { useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { nextTab } from "@/lib/tabs";
import { Ticks } from "./parts";

export interface TabItem {
  id: string;
  label: string;
  ticks: readonly string[];
  mock: ReactNode;
}

/** WAI-ARIA-Tabs: nur der aktive Tab ist per Tab-Taste erreichbar, Pfeiltasten wechseln */
export function Tabs({ label, tabs }: { label: string; tabs: TabItem[] }) {
  const [active, setActive] = useState(0);
  const refs = useRef<(HTMLButtonElement | null)[]>([]);

  function onKeyDown(event: KeyboardEvent, index: number) {
    const next = nextTab(event.key, index, tabs.length);
    if (next === null) return;
    event.preventDefault();
    setActive(next);
    refs.current[next]?.focus();
  }

  return (
    <>
      <div role="tablist" aria-label={label} className="mb-7 flex flex-wrap gap-2">
        {tabs.map((tab, i) => (
          <button
            key={tab.id}
            ref={(el) => {
              refs.current[i] = el;
            }}
            type="button"
            role="tab"
            id={`tab-${tab.id}`}
            aria-selected={i === active}
            aria-controls={`panel-${tab.id}`}
            tabIndex={i === active ? 0 : -1}
            onClick={() => setActive(i)}
            onKeyDown={(event) => onKeyDown(event, i)}
            className={`min-h-11 rounded-full border px-4 text-sm font-medium ${i === active ? "border-brand bg-brand text-brand-contrast" : "border-border bg-surface text-text hover:border-muted"}`}
          >
            {tab.label}
          </button>
        ))}
      </div>
      {tabs.map((tab, i) => (
        <div
          key={tab.id}
          role="tabpanel"
          id={`panel-${tab.id}`}
          aria-labelledby={`tab-${tab.id}`}
          hidden={i !== active}
          className="grid items-center gap-8 lg:grid-cols-[1fr_1.1fr]"
        >
          <Ticks items={tab.ticks} />
          {tab.mock}
        </div>
      ))}
    </>
  );
}
