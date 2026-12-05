import Link from "next/link";
import type { ReactNode } from "react";
import { PERMISSIONS } from "@wawisys/db/roles";
import { AppIcon, AppStatusBadge, Badge, PermissionList } from "@wawisys/ui";
import { accessOf, CATEGORIES, priceLabel, WIRKT_IN, type App, type AppStatus } from "./catalog";

/**
 * Detailseite einer App. Aktionen (Installieren, Öffnen, Benachrichtigen) kommen als Slot von der
 * jeweiligen App; `aside` ergänzt die Seitenspalte (im Backend z. B. der Verlauf).
 */
export function AppDetail({
  app,
  status,
  actions,
  stickyActions,
  aside,
  basePath = "/apps",
}: {
  app: App;
  status: AppStatus;
  actions: ReactNode;
  /** Handy: feste Leiste unten (ohne Nebenaktionen wie Deinstallieren) */
  stickyActions: ReactNode;
  aside?: ReactNode;
  basePath?: string;
}) {
  const permissions = app.berechtigungen.map((scope) => ({
    scope,
    label: PERMISSIONS[scope],
    access: accessOf(scope),
  }));

  return (
    <div className="pb-24 sm:pb-0">
      <nav
        aria-label="Brotkrumen"
        className="mb-6 flex flex-wrap items-center gap-2 text-sm text-muted"
      >
        <Link href={basePath} className="inline-flex min-h-11 items-center hover:text-text">
          Apps
        </Link>
        <span aria-hidden>/</span>
        <Link
          href={`${basePath}?kategorie=${app.kategorie}`}
          className="inline-flex min-h-11 items-center hover:text-text"
        >
          {CATEGORIES[app.kategorie]}
        </Link>
        <span aria-hidden>/</span>
        <span aria-current="page" className="text-text">
          {app.name}
        </span>
      </nav>

      <div className="mb-8 flex flex-wrap items-start gap-4">
        <AppIcon label={app.kuerzel} tone={app.ton} size="lg" />
        <div className="min-w-0 flex-1 space-y-2">
          <h1 className="text-3xl font-semibold tracking-tight">{app.name}</h1>
          <div className="flex flex-wrap gap-2">
            <AppStatusBadge status={status} />
            <Badge>{app.anbieter === "wawisys" ? "von wawisys" : "Partner"}</Badge>
            {app.wirktIn.map((w) => (
              <Badge key={w}>{WIRKT_IN[w]}</Badge>
            ))}
          </div>
        </div>
        <div className="hidden flex-wrap gap-2 sm:flex">{actions}</div>
      </div>

      <div className="grid gap-8 lg:grid-cols-[1fr_320px]">
        <div className="min-w-0 space-y-8">
          <Screens app={app} />
          <section className="space-y-3">
            <h2 className="text-xl font-semibold tracking-tight">Was die App macht</h2>
            <p className="text-muted">{app.kurz}</p>
            {app.beschreibung.map((text) => (
              <p key={text}>{text}</p>
            ))}
          </section>
          <section className="space-y-3">
            <h2 className="text-xl font-semibold tracking-tight">So funktioniert’s</h2>
            <ul className="space-y-2">
              {[
                app.status === "builtin"
                  ? "Fest eingebaut – einrichten unter Einstellungen → Zahlung"
                  : "Installieren und Rechte bestätigen",
                `Die App erscheint unter Einstellungen → Apps${app.wirktIn.includes("shop") ? " und wirkt im Shop" : ""}`,
                "Jederzeit entfernen – die Freigabe endet sofort",
              ].map((step) => (
                <li key={step} className="flex gap-2.5">
                  <span aria-hidden className="mt-2.5 size-1.5 flex-none rounded-full bg-brand" />
                  {step}
                </li>
              ))}
            </ul>
          </section>
        </div>

        <aside className="space-y-4">
          <section className="rounded-card border border-border bg-surface p-4">
            <h2 className="mb-1 font-semibold">Diese App darf</h2>
            <PermissionList
              items={permissions}
              empty={
                app.status === "soon"
                  ? "Die Rechte stehen fest, sobald die App verfügbar ist."
                  : "Eingebaut – keine zusätzlichen Rechte."
              }
            />
          </section>
          <section className="rounded-card border border-border bg-surface p-4">
            <h2 className="mb-2 font-semibold">Details</h2>
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-sm">
              <dt className="text-muted">Anbieter</dt>
              <dd>{app.anbieter === "wawisys" ? "wawisys" : "Partner"}</dd>
              <dt className="text-muted">Preis</dt>
              <dd>{priceLabel(app)}</dd>
              <dt className="text-muted">Daten liegen</dt>
              <dd>in Deutschland</dd>
              <dt className="text-muted">Sprache</dt>
              <dd>Deutsch</dd>
            </dl>
          </section>
          <section className="rounded-card border border-border bg-surface p-4 text-sm">
            <h2 className="mb-2 font-semibold">Hilfe</h2>
            <a
              href={`mailto:hello@wawisys.com?subject=${encodeURIComponent(app.name)}`}
              className="inline-flex min-h-11 items-center font-medium text-brand-text"
            >
              Support kontaktieren
            </a>
          </section>
          {aside}
        </aside>
      </div>

      <div className="fixed inset-x-0 bottom-0 z-30 flex items-center gap-3 border-t border-border bg-surface/95 px-4 py-3 pb-[max(12px,env(safe-area-inset-bottom))] backdrop-blur sm:hidden">
        <AppIcon label={app.kuerzel} tone={app.ton} />
        <div className="flex flex-1 justify-end gap-2 [&>*]:flex-1">{stickyActions}</div>
      </div>
    </div>
  );
}

/** Bildschirmfotos: bis echte Aufnahmen da sind, schematische Ansichten (dekorativ) */
function Screens({ app }: { app: App }) {
  const shots = [
    {
      title: app.name,
      rows: [
        ["Verbinden", "erledigt"],
        ["Probelauf", "0 Fehler"],
      ],
    },
    {
      title: "Protokoll",
      rows: [
        ["10:42", "Lauf gestartet"],
        ["10:45", "fertig"],
      ],
    },
    { title: "Am Handy", rows: [["Status", "aktiv"]] },
  ];
  return (
    <div
      aria-hidden
      className="-mx-4 flex snap-x snap-mandatory gap-3 overflow-x-auto px-4 pb-2 sm:mx-0 sm:px-0"
    >
      {shots.map((shot) => (
        <div
          key={shot.title}
          className="flex aspect-[4/3] w-64 flex-none snap-start flex-col gap-2 rounded-card border border-border bg-bg p-4 text-xs"
        >
          <b className="text-sm">{shot.title}</b>
          {shot.rows.map(([a, b]) => (
            <div
              key={a}
              className="flex justify-between rounded-md border border-border bg-surface px-2 py-1.5"
            >
              <span>{a}</span>
              <span className="text-muted">{b}</span>
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}
