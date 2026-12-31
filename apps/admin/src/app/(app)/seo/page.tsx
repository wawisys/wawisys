import type { Metadata } from "next";
import Link from "next/link";
import {
  checkSeo,
  effectiveTitle,
  entryKey,
  groupFindings,
  SEO_CHECKS,
  SEO_KIND_LABELS,
  seoOverview,
  withTenant,
  type SeoEntry,
  type SeoKind,
  type SeoLevel,
  primaryDomain,
} from "@wawisys/db";
import { Alert, Badge, Card, type BadgeTone } from "@wawisys/ui";
import { PageHeader } from "@/components/page-header";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/session";
import { shopUrl } from "@/lib/urls";
import { AiCrawlers } from "./ai-crawlers";
import { SiteVerificationCard } from "./site-verification";
import { fixHref, seoEditHref } from "./links";

export const metadata: Metadata = { title: "SEO" };

/*
 * SEO-Bereich: Onpage-Prüfung aller Shop-Seiten aus den Daten (Regeln nach wanalyse,
 * packages/db/src/seo-rules.ts) mit Link zum Beheben, dazu Titel und Beschreibung je Seite.
 */

const LEVELS: Record<SeoLevel, { label: string; tone: BadgeTone }> = {
  error: { label: "Fehler", tone: "danger" },
  warning: { label: "Warnung", tone: "warning" },
  notice: { label: "Hinweis", tone: "info" },
};

/** Höchstens so viele Seiten je Befund – große Kataloge bleiben schnell */
const SHOWN = 100;

/** Was der Shop von selbst richtig macht – nur, was er nachweislich tut */
const AUTOMATIC = [
  "Kanonische Adresse (canonical) auf jeder Seite",
  "Sitemap (/sitemap.xml) und robots.txt",
  "Strukturierte Daten für Artikel mit Preis und Verfügbarkeit, dazu Brotkrumen",
  "Blätterseiten mit „Seite 2“ im Titel",
  "Entwürfe, inaktive Artikel und Seiten „nur für Mitglieder“ nicht in Google",
  "Häufige Fragen sichtbar unter dem Inhalt und als FAQ-Daten (FAQPage) für Google und KI-Suche",
  "llms.txt mit den wichtigsten Seiten für KI-Suchmaschinen",
];

/** Reiter: Seiten (mit Startseite und Beiträgen), Kategorien, Artikel – Adresse ?bereich=… */
const TABS = [
  { slug: "seiten", label: "Seiten", kinds: ["home", "page", "post"] },
  { slug: "kategorien", label: "Kategorien", kinds: ["category"] },
  { slug: "artikel", label: "Artikel", kinds: ["product"] },
] as const satisfies readonly { slug: string; label: string; kinds: readonly SeoKind[] }[];

/** Einträge je Seite der Liste „Alle …“ */
const PAGE_SIZE = 50;

type Props = { searchParams: Promise<{ bereich?: string; seite?: string }> };

export default async function SeoPage({ searchParams }: Props) {
  const { tenant } = await requirePermission("shop:design");
  const params = await searchParams;
  const tab = TABS.find((t) => t.slug === params.bereich) ?? TABS[0];
  const data = await withTenant(db, tenant.tenantId, async (tx) => {
    const overview = await seoOverview(tx);
    return overview ? { overview, domain: await primaryDomain(tx, overview.shopId) } : null;
  });
  const overview = data?.overview;
  if (!data || !overview) {
    return (
      <>
        <PageHeader title="SEO" />
        <Alert tone="info">Noch kein Shop angelegt.</Alert>
      </>
    );
  }
  // Doppelte Titel usw. zählen über alle Seiten; gezeigt wird nur der gewählte Reiter
  const all = checkSeo(overview.entries, overview.shopName);
  const inTab = (e: SeoEntry) => (tab.kinds as readonly SeoKind[]).includes(e.kind);
  const entries = overview.entries.filter(inTab);
  const byKey = new Map(overview.entries.map((e) => [entryKey(e), e]));
  const findings = all.filter((f) => inTab(byKey.get(f.entry)!));
  const groups = groupFindings(findings);
  const counts = new Map(
    TABS.map((t) => [
      t.slug,
      overview.entries.filter((e) => (t.kinds as readonly SeoKind[]).includes(e.kind)).length,
    ]),
  );
  const pages = Math.max(1, Math.ceil(entries.length / PAGE_SIZE));
  const page = Math.min(pages, Math.max(1, Number.parseInt(params.seite ?? "1", 10) || 1));
  const listed = entries.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const tabHref = (slug: string, seite?: number) =>
    `/seo?bereich=${slug}${seite && seite > 1 ? `&seite=${seite}` : ""}`;
  const count = (level: SeoLevel) =>
    findings.filter((f) => SEO_CHECKS[f.check].level === level).length;
  const flagged = new Set(
    findings.filter((f) => SEO_CHECKS[f.check].level !== "notice").map((f) => f.entry),
  );
  const clean = entries.filter((e) => !flagged.has(entryKey(e)) && !e.noindex).length;
  const home = overview.entries[0]!;
  const origin = data.domain ? `https://${data.domain}` : shopUrl(overview.shopSlug);

  return (
    <>
      <PageHeader title="SEO" />
      <div className="space-y-4">
        <p className="text-sm text-muted">
          Die wichtigsten Onpage-Prüfungen für alle Seiten deines Shops: Hauptkeyword, Titel,
          Meta-Beschreibung, Überschrift, Textmenge, Alt-Texte und Adressen. Geprüft wird, was der
          Shop gerade zeigt; Entwürfe und inaktive Artikel zählen nicht.
        </p>

        {!overview.live || !overview.searchIndexing ? (
          <Alert tone="danger">
            {overview.live
              ? "Dein Shop ist für Suchmaschinen gesperrt (noindex). "
              : "Dein Shop ist noch nicht geöffnet – Google nimmt ihn erst danach auf. "}
            <Link href="/einstellungen/livegang" className="font-medium underline">
              Zu „Livegang“
            </Link>
          </Alert>
        ) : null}

        <nav aria-label="Bereich wählen" className="flex flex-wrap gap-2">
          {TABS.map((t) => (
            <Link
              key={t.slug}
              href={tabHref(t.slug)}
              aria-current={t.slug === tab.slug ? "page" : undefined}
              className="inline-flex min-h-11 items-center gap-2 rounded-control border border-border px-4 text-sm font-medium aria-[current=page]:border-brand aria-[current=page]:bg-brand-soft aria-[current=page]:text-brand"
            >
              {t.label}
              <span className="text-xs text-muted">{counts.get(t.slug)}</span>
            </Link>
          ))}
        </nav>

        <Card className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Stat label={`${tab.label} geprüft`} value={entries.length} />
          <Stat label="Ohne Fehler und Warnung" value={clean} />
          <Stat label="Fehler" value={count("error")} tone={count("error") ? "text-danger" : ""} />
          <Stat label="Warnungen" value={count("warning")} />
        </Card>

        {tab.slug === "seiten" ? (
          <Card className="flex flex-wrap items-center gap-3">
            <div className="min-w-0 flex-1">
              <h2 className="font-medium">Startseite</h2>
              <p className="truncate text-sm text-muted">
                {effectiveTitle(home, overview.shopName)}
              </p>
            </div>
            <Link
              href={seoEditHref(home)}
              className="inline-flex min-h-11 items-center rounded-control bg-brand px-4 text-sm font-medium text-brand-contrast hover:opacity-90"
            >
              Titel und Beschreibung
            </Link>
          </Card>
        ) : null}

        <section className="space-y-2" aria-labelledby="seo-findings">
          <h2 id="seo-findings" className="font-medium">
            Befunde
          </h2>
          {groups.length === 0 ? (
            <Alert tone="success">Keine Befunde – alle {tab.label} bestehen die Prüfung.</Alert>
          ) : (
            groups.map(([check, list]) => {
              const info = SEO_CHECKS[check];
              const level = LEVELS[info.level];
              return (
                <details
                  key={check}
                  className="rounded-card border border-border bg-surface"
                  open={info.level === "error"}
                >
                  <summary className="flex min-h-11 cursor-pointer flex-wrap items-center gap-2 px-4 py-2">
                    <Badge tone={level.tone}>{level.label}</Badge>
                    <span className="font-medium">{info.title}</span>
                    <span className="text-sm text-muted">
                      {list.length} {list.length === 1 ? "Seite" : "Seiten"}
                    </span>
                  </summary>
                  <p className="px-4 pb-2 text-sm text-muted">{info.hint}</p>
                  <ul className="divide-y divide-border border-t border-border">
                    {list.slice(0, SHOWN).map((f) => {
                      const entry = byKey.get(f.entry)!;
                      const fix = fixHref(check, entry);
                      return (
                        <li key={f.entry} className="flex flex-wrap items-center gap-2 px-4 py-2">
                          <EntryName entry={entry} detail={f.detail} />
                          {fix ? (
                            <Link
                              href={fix.href}
                              className="inline-flex min-h-11 items-center text-sm font-medium text-brand underline"
                            >
                              {fix.label}
                            </Link>
                          ) : null}
                        </li>
                      );
                    })}
                    {list.length > SHOWN ? (
                      <li className="px-4 py-2 text-sm text-muted">
                        … und {list.length - SHOWN} weitere. Behebe die ersten, dann rücken die
                        nächsten nach.
                      </li>
                    ) : null}
                  </ul>
                </details>
              );
            })
          )}
        </section>

        <details
          className="rounded-card border border-border bg-surface"
          open={params.seite !== undefined}
        >
          <summary className="flex min-h-11 cursor-pointer items-center px-4 py-2 font-medium">
            Alle {tab.label} ({entries.length})
          </summary>
          <ul className="divide-y divide-border border-t border-border">
            {listed.map((entry) => (
              <li key={entryKey(entry)} className="flex flex-wrap items-center gap-2 px-4 py-2">
                <EntryName
                  entry={entry}
                  detail={[
                    entry.seoKeyword ? `Keyword „${entry.seoKeyword}“` : "",
                    entry.seoTitle || entry.seoDescription ? "eigene Angaben" : "automatisch",
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                />
                <Link
                  href={seoEditHref(entry)}
                  className="inline-flex min-h-11 items-center text-sm font-medium text-brand underline"
                >
                  Bearbeiten
                </Link>
              </li>
            ))}
          </ul>
          {pages > 1 ? (
            <nav
              aria-label={`Alle ${tab.label} blättern`}
              className="flex flex-wrap items-center gap-2 border-t border-border px-4 py-2 text-sm"
            >
              {page > 1 ? (
                <Link
                  href={tabHref(tab.slug, page - 1)}
                  className="inline-flex min-h-11 items-center font-medium text-brand underline"
                >
                  Zurück
                </Link>
              ) : null}
              <span className="text-muted">
                Seite {page} von {pages}
              </span>
              {page < pages ? (
                <Link
                  href={tabHref(tab.slug, page + 1)}
                  className="inline-flex min-h-11 items-center font-medium text-brand underline"
                >
                  Weiter
                </Link>
              ) : null}
            </nav>
          ) : null}
        </details>

        <AiCrawlers allowed={overview.aiCrawlers} origin={origin} />

        <SiteVerificationCard codes={overview.siteVerification} />

        <Card className="space-y-2">
          <h2 className="font-medium">Erledigt der Shop automatisch</h2>
          <ul className="list-inside list-disc space-y-1 text-sm text-muted">
            {AUTOMATIC.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        </Card>
      </div>
    </>
  );
}

function Stat({ label, value, tone = "" }: { label: string; value: number; tone?: string }) {
  return (
    <div>
      <p className={`text-2xl font-semibold ${tone}`}>{value}</p>
      <p className="text-sm text-muted">{label}</p>
    </div>
  );
}

function EntryName({ entry, detail }: { entry: SeoEntry; detail: string }) {
  return (
    <div className="min-w-0 flex-1">
      <span className="block truncate">{entry.name}</span>
      <span className="text-xs text-muted">
        {SEO_KIND_LABELS[entry.kind]} · {entry.path}
        {detail ? ` · ${detail}` : ""}
      </span>
    </div>
  );
}
