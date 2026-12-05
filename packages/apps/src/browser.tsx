"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { AppCard, AppIcon, AppStatusBadge, buttonClass, CategoryChips } from "@wawisys/ui";
import { CATEGORIES, priceLabel, WIRKT_IN, type App, type Category } from "./catalog";
import {
  countByCategory,
  EMPTY_FILTER,
  filterApps,
  isPlain,
  statusOf,
  type AppFilter,
} from "./filter";

type ListKey = "wirktIn" | "anbieter" | "status";

const FILTER_GROUPS: { title: string; key: ListKey; options: [string, string][] }[] = [
  {
    title: "Wirkt in",
    key: "wirktIn",
    options: [
      ["admin", "Warenwirtschaft"],
      ["shop", "Shop"],
    ],
  },
  {
    title: "Anbieter",
    key: "anbieter",
    options: [
      ["wawisys", "Von wawisys"],
      ["partner", "Partner"],
    ],
  },
  {
    title: "Status",
    key: "status",
    options: [
      ["live", "Verfügbar"],
      ["installed", "Installiert"],
      ["soon", "Bald"],
    ],
  },
];

export function metaOf(app: App): string {
  const vendor = app.anbieter === "wawisys" ? "von wawisys" : "Partner";
  return `${vendor} · ${app.wirktIn.map((w) => WIRKT_IN[w]).join(" + ")}`;
}

/**
 * Liste des Marktplatzes. `installed` nur im Backend (sonst gibt es den Filter „Installiert“
 * nicht). Die Kategorie lässt sich per ?kategorie=… vorwählen (Brotkrumen der Detailseite).
 */
export function AppBrowser({
  apps,
  installed = [],
  basePath = "/apps",
  developerHref,
}: {
  apps: App[];
  installed?: string[];
  basePath?: string;
  developerHref: string;
}) {
  const [filter, setFilter] = useState<AppFilter>(EMPTY_FILTER);
  const search = useRef<HTMLInputElement>(null);
  const sheet = useRef<HTMLDialogElement>(null);
  const installedSet = useMemo(() => new Set(installed), [installed]);
  const showInstalled = installed.length > 0;

  useEffect(() => {
    const wanted = new URLSearchParams(window.location.search).get("kategorie");
    if (wanted && Object.hasOwn(CATEGORIES, wanted)) {
      setFilter((f) => ({ ...f, category: wanted as Category }));
    }
    function onKey(event: KeyboardEvent) {
      const target = event.target as HTMLElement | null;
      const typing = target?.closest("input, textarea, select, [contenteditable]");
      if (event.key === "/" && !typing) {
        event.preventDefault();
        search.current?.focus();
      }
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  const list = filterApps(apps, filter, installedSet);
  const plain = isPlain(filter);
  const counts = countByCategory(apps);
  const featured = apps.filter((a) => a.empfohlen);

  function toggle(key: ListKey, value: string) {
    setFilter((f) => {
      const current = f[key] as string[];
      const next = current.includes(value)
        ? current.filter((v) => v !== value)
        : [...current, value];
      return { ...f, [key]: next };
    });
  }

  const groups = FILTER_GROUPS.map((g) =>
    g.key === "status" && !showInstalled
      ? { ...g, options: g.options.filter(([v]) => v !== "installed") }
      : g,
  );

  const filters = (
    <div className="flex flex-col gap-5">
      {groups.map((group) => (
        <fieldset key={group.key}>
          <legend className="mb-1 text-sm font-semibold">{group.title}</legend>
          {group.options.map(([value, label]) => (
            <label
              key={value}
              className="flex min-h-11 cursor-pointer items-center gap-2.5 text-sm"
            >
              <input
                type="checkbox"
                className="size-4 accent-brand"
                checked={(filter[group.key] as string[]).includes(value)}
                onChange={() => toggle(group.key, value)}
              />
              {label}
            </label>
          ))}
        </fieldset>
      ))}
      <fieldset>
        <legend className="mb-1 text-sm font-semibold">Preis</legend>
        <label className="flex min-h-11 cursor-pointer items-center gap-2.5 text-sm">
          <input
            type="checkbox"
            className="size-4 accent-brand"
            checked={filter.kostenlos}
            onChange={(e) => setFilter((f) => ({ ...f, kostenlos: e.target.checked }))}
          />
          Kostenlos
        </label>
      </fieldset>
    </div>
  );

  const card = (app: App) => (
    <AppCard
      linkAs={Link}
      href={`${basePath}/${app.slug}`}
      icon={<AppIcon label={app.kuerzel} tone={app.ton} />}
      name={app.name}
      meta={metaOf(app)}
      short={app.kurz}
      status={<AppStatusBadge status={statusOf(app, installedSet)} />}
      price={priceLabel(app)}
    />
  );

  return (
    <>
      <div className="mb-8 space-y-5">
        <label className="flex min-h-12 max-w-xl items-center gap-2.5 rounded-control border border-border bg-surface px-3.5 focus-within:border-brand">
          <svg
            aria-hidden
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            className="flex-none text-muted"
          >
            <circle cx="11" cy="11" r="7" />
            <path d="m20 20-3.5-3.5" />
          </svg>
          <input
            ref={search}
            type="search"
            value={filter.query}
            onChange={(e) => setFilter((f) => ({ ...f, query: e.target.value }))}
            placeholder="Apps suchen, z. B. „DHL“ oder „Import“"
            aria-label="Apps suchen"
            className="min-w-0 flex-1 bg-transparent py-2.5 outline-none"
          />
          <kbd className="hidden rounded border border-border px-1.5 font-mono text-xs text-muted sm:inline">
            /
          </kbd>
        </label>
        <CategoryChips
          items={[
            { key: "all" as const, label: "Alle", count: counts.all },
            ...(Object.keys(CATEGORIES) as Category[]).map((key) => ({
              key,
              label: CATEGORIES[key],
              count: counts[key] ?? 0,
            })),
          ]}
          active={filter.category}
          onSelect={(category) => setFilter((f) => ({ ...f, category }))}
        />
      </div>

      <div className="grid gap-8 lg:grid-cols-[200px_1fr]">
        <aside aria-label="Filter" className="hidden lg:block">
          {filters}
        </aside>
        <div className="min-w-0 space-y-8">
          {plain && featured.length > 0 ? (
            <section className="space-y-4">
              <h2 className="text-xl font-semibold tracking-tight">Empfohlen</h2>
              <ul className="grid gap-4 md:grid-cols-2">
                {featured.map((app) => (
                  <li key={app.id}>{card(app)}</li>
                ))}
              </ul>
            </section>
          ) : null}

          <section className="space-y-4">
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-xl font-semibold tracking-tight" aria-live="polite">
                {plain ? "Alle Apps" : `${list.length} ${list.length === 1 ? "App" : "Apps"}`}
              </h2>
              <button
                type="button"
                onClick={() => sheet.current?.showModal()}
                className={buttonClass("secondary", "lg:hidden")}
              >
                Filter
              </button>
            </div>
            {list.length > 0 ? (
              <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                {list.map((app) => (
                  <li key={app.id}>{card(app)}</li>
                ))}
              </ul>
            ) : (
              <p className="rounded-card border border-dashed border-border p-8 text-center text-muted">
                Keine App gefunden.{" "}
                <a
                  href="mailto:hello@wawisys.com?subject=App-Vorschlag"
                  className="inline-flex min-h-11 items-center font-medium text-brand-text"
                >
                  App vorschlagen
                </a>
              </p>
            )}
          </section>

          <DeveloperBox href={developerHref} />
        </div>
      </div>

      <dialog
        ref={sheet}
        aria-labelledby="filter-title"
        onClick={(e) => e.target === e.currentTarget && sheet.current?.close()}
        className="m-0 mt-auto w-full max-w-none rounded-t-2xl bg-surface p-5 text-text backdrop:bg-ink/50"
      >
        <div aria-hidden className="mx-auto mb-4 h-1.5 w-10 rounded-full bg-border" />
        <h2 id="filter-title" className="mb-3 text-lg font-semibold">
          Filter
        </h2>
        {filters}
        <button
          type="button"
          onClick={() => sheet.current?.close()}
          className={buttonClass("primary", "mt-5 w-full")}
        >
          {list.length} {list.length === 1 ? "Ergebnis" : "Ergebnisse"} zeigen
        </button>
      </dialog>
    </>
  );
}

function DeveloperBox({ href }: { href: string }): ReactNode {
  return (
    <section
      id="entwickler"
      className="grid gap-6 rounded-card bg-ink p-6 text-ink-text sm:p-8 md:grid-cols-2"
    >
      <div className="space-y-3">
        <h2 className="text-2xl font-semibold tracking-tight">Eigene App bauen</h2>
        <p className="text-ink-muted">
          REST-API, Webhooks und API-Schlüssel mit Berechtigungen – dieselbe Grundlage, auf der
          unsere Importer und Claude laufen. Partner-Apps mit eigener Anmeldung (OAuth) folgen.
        </p>
        <a
          href={href}
          className="inline-flex min-h-11 items-center rounded-control bg-ink-text px-4 text-sm font-medium text-ink"
        >
          API-Beschreibung (OpenAPI)
        </a>
      </div>
      <ol className="space-y-2.5 text-sm">
        {[
          "Entwicklerkonto anlegen und App registrieren",
          "Berechtigungen festlegen, in einem Test-Shop ausprobieren",
          "Einreichen – wir prüfen Datenschutz, Rechte und Funktion",
          "Freigabe im Marktplatz",
        ].map((step, i) => (
          <li key={step} className="flex items-baseline gap-3">
            <span className="font-mono text-xs text-ink-brand">
              {String(i + 1).padStart(2, "0")}
            </span>
            {step}
          </li>
        ))}
      </ol>
    </section>
  );
}
