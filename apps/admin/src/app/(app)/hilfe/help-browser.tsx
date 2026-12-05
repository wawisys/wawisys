"use client";

import Link from "next/link";
import { useState } from "react";
import { ChevronDown, ChevronRight, Search } from "lucide-react";
import { Badge, Card, Input } from "@wawisys/ui";
import type { HelpSection } from "@/lib/help";

/** Suche ohne Groß-/Kleinschreibung und Umlaut-Unterschiede (ä = ae) */
const norm = (s: string) =>
  s.toLowerCase().replace(/ä/g, "ae").replace(/ö/g, "oe").replace(/ü/g, "ue").replace(/ß/g, "ss");

export function HelpBrowser({ sections }: { sections: HelpSection[] }) {
  const [query, setQuery] = useState("");
  const words = norm(query).split(/\s+/).filter(Boolean);
  const filtered = sections
    .map((s) => ({
      ...s,
      topics: s.topics.filter((t) => {
        const hay = norm(
          [t.title, t.text, t.keywords, s.title, ...(t.steps ?? []), ...(t.tips ?? [])].join(" "),
        );
        return words.every((w) => hay.includes(w));
      }),
    }))
    .filter((s) => s.topics.length > 0);
  const count = filtered.reduce((n, s) => n + s.topics.length, 0);

  return (
    <div className="space-y-6">
      <p className="text-sm text-muted">
        Alle Funktionen von wawisys auf einen Blick – Warenwirtschaft, Shop, Apps und Anbindungen.
        Tippe ein Thema an: Dort steht, wie es geht und was du wissen solltest, mit dem Weg direkt
        an die richtige Stelle.
      </p>
      <div className="relative">
        <Search
          aria-hidden
          className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted"
        />
        <Input
          type="search"
          aria-label="Hilfe durchsuchen"
          placeholder="Suchen, z. B. Rechnung, Domain, Abo"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          className="pl-9"
        />
      </div>
      {words.length > 0 ? (
        <p role="status" className="text-sm text-muted">
          {count === 0 ? "Nichts gefunden." : `${count} Treffer`}
        </p>
      ) : (
        <nav aria-label="Bereiche" className="flex flex-wrap gap-2">
          {sections.map((s) => (
            <a
              key={s.id}
              href={`#${s.id}`}
              className="inline-flex min-h-11 items-center rounded-full border border-border px-4 text-sm hover:bg-bg"
            >
              {s.title}
            </a>
          ))}
        </nav>
      )}
      {filtered.map((section) => (
        <section key={section.id} id={section.id} className="scroll-mt-20 space-y-2">
          <div>
            <h2 className="font-medium">{section.title}</h2>
            <p className="text-sm text-muted">{section.intro}</p>
          </div>
          <Card className="p-0 sm:p-0">
            <ul className="divide-y divide-border">
              {section.topics.map((topic) => (
                <li key={`${topic.href}-${topic.title}`}>
                  {/* Beim Suchen offen, damit man sieht, wo der Treffer steht */}
                  <details open={words.length > 0} className="group">
                    <summary className="flex min-h-14 cursor-pointer list-none items-center gap-3 px-4 py-3 hover:bg-bg [&::-webkit-details-marker]:hidden">
                      <span className="min-w-0 flex-1">
                        <span className="flex flex-wrap items-center gap-2 font-medium">
                          {topic.title}
                          {topic.soon ? <Badge>Demnächst</Badge> : null}
                        </span>
                        <span className="block text-sm text-muted">{topic.text}</span>
                      </span>
                      <ChevronDown
                        aria-hidden
                        className="size-4 shrink-0 text-muted transition-transform group-open:rotate-180"
                      />
                    </summary>
                    <div className="space-y-3 px-4 pb-4 text-sm">
                      {topic.steps?.length ? (
                        <div>
                          <p className="font-medium">So geht&apos;s</p>
                          <ol className="mt-1 list-decimal space-y-1 pl-5">
                            {topic.steps.map((step) => (
                              <li key={step}>{step}</li>
                            ))}
                          </ol>
                        </div>
                      ) : null}
                      {topic.tips?.length ? (
                        <div>
                          <p className="font-medium">Gut zu wissen</p>
                          <ul className="mt-1 list-disc space-y-1 pl-5 text-muted">
                            {topic.tips.map((tip) => (
                              <li key={tip}>{tip}</li>
                            ))}
                          </ul>
                        </div>
                      ) : null}
                      <Link
                        href={topic.href}
                        className="inline-flex min-h-11 items-center gap-1 font-medium text-brand hover:underline"
                      >
                        {topic.soon ? "Im App-Katalog ansehen" : `Zu „${topic.title}“`}
                        <ChevronRight aria-hidden className="size-4" />
                      </Link>
                    </div>
                  </details>
                </li>
              ))}
            </ul>
          </Card>
        </section>
      ))}
    </div>
  );
}
