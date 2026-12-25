import type { Metadata } from "next";
import Link from "next/link";
import { BadgeCheck, MessageCircleQuestion, Settings, Star } from "lucide-react";
import { z } from "zod";
import {
  formatReviewAnswer,
  getReviewSettings,
  listReviews,
  openReportsFor,
  questionStatusCounts,
  reportedReviewCount,
  reviewedProducts,
  reviewRequestStats,
  reviewStatusCounts,
  reviewTags,
  withTenant,
  type AdminReviewStatus,
} from "@wawisys/db";
import { Alert, Badge, buttonClass, Card, cn } from "@wawisys/ui";
import { PageHeader } from "@/components/page-header";
import { SectionTabs } from "@/components/section-tabs";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/session";
import {
  BulkActions,
  ModerateButtons,
  ReplyForm,
  ReportDecision,
  SelectReview,
} from "./review-controls";

export const metadata: Metadata = { title: "Bewertungen" };

const FIELD =
  "block min-h-11 w-full rounded-control border border-border bg-surface px-3 text-base sm:text-sm";

const TABS: { key: AdminReviewStatus | "alle"; label: string }[] = [
  { key: "alle", label: "Alle" },
  { key: "pending", label: "Zur Prüfung" },
  { key: "published", label: "Veröffentlicht" },
  { key: "hidden", label: "Verborgen" },
];

const STATUS = {
  pending: { label: "Zur Prüfung", tone: "warning" },
  published: { label: "Veröffentlicht", tone: "brand" },
  hidden: { label: "Verborgen", tone: "neutral" },
} as const;

const KINDS = { artikel: "product", shop: "shop" } as const;

const SOURCES: Record<string, string> = {
  request: "Über Bitte um Bewertung",
  import: "Übernommen",
};

type Search = {
  status?: string;
  sterne?: string;
  artikel?: string;
  art?: string;
  schlagwort?: string;
  verifiziert?: string;
  fotos?: string;
  offen?: string;
  gemeldet?: string;
  q?: string;
};

const formatDate = (d: Date) =>
  d.toLocaleString("de-DE", { dateStyle: "medium", timeStyle: "short", timeZone: "Europe/Berlin" });

export default async function ReviewsPage({ searchParams }: { searchParams: Promise<Search> }) {
  const { tenant } = await requirePermission("reviews:write");
  const search = await searchParams;
  const status = TABS.find((t) => t.key === search.status && t.key !== "alle")?.key as
    AdminReviewStatus | undefined;
  const stars = Number(search.sterne);
  const filter = {
    status,
    stars: Number.isInteger(stars) && stars >= 1 && stars <= 5 ? stars : undefined,
    productId: z.uuid().safeParse(search.artikel).data,
    kind: search.art === "shop" || search.art === "artikel" ? KINDS[search.art] : undefined,
    tag: search.schlagwort?.trim().slice(0, 30) || undefined,
    verified: search.verifiziert === "1",
    photos: search.fotos === "1",
    unanswered: search.offen === "1",
    reported: search.gemeldet === "1",
    query: search.q?.trim().slice(0, 100) || undefined,
  };
  const filtered = Boolean(
    filter.kind ||
    filter.stars ||
    filter.productId ||
    filter.tag ||
    filter.verified ||
    filter.photos ||
    filter.unanswered ||
    filter.reported ||
    filter.query,
  );
  const { settings, reviews, reports, reported, counts, stats, tags, reviewed, questions } =
    await withTenant(db, tenant.tenantId, async (tx) => {
      const reviews = await listReviews(tx, filter);
      return {
        reviews,
        reports: await openReportsFor(
          tx,
          reviews.map((r) => r.id),
        ),
        reported: await reportedReviewCount(tx),
        settings: await getReviewSettings(tx),
        tags: await reviewTags(tx),
        reviewed: await reviewedProducts(tx),
        counts: await reviewStatusCounts(tx),
        stats: await reviewRequestStats(tx),
        questions: await questionStatusCounts(tx),
      };
    });
  /** Adresse mit den aktuellen Filtern und geändertem Status */
  const tabHref = (key: string) => {
    const q = new URLSearchParams(
      Object.entries(search).filter(
        (e): e is [string, string] => typeof e[1] === "string" && e[0] !== "status",
      ),
    );
    if (key !== "alle") q.set("status", key);
    const query = q.toString();
    return `/bewertungen${query ? `?${query}` : ""}`;
  };
  const total = counts.pending + counts.published + counts.hidden;

  return (
    <>
      <SectionTabs section="kunden" current="bewertungen" />
      <PageHeader title="Bewertungen">
        <Link href="/bewertungen/kundenfragen" className={buttonClass("secondary")}>
          <MessageCircleQuestion aria-hidden className="size-4" />
          Kundenfragen
          {questions.open > 0 ? <Badge tone="warning">{questions.open} offen</Badge> : null}
        </Link>
        <Link href="/bewertungen/umzug" className={buttonClass("secondary")}>
          Import und Export
        </Link>
        <Link href="/einstellungen/bewertungen" className={buttonClass("secondary")}>
          <Settings aria-hidden className="size-4" />
          Einstellungen
        </Link>
      </PageHeader>
      {!settings.enabled ? (
        <Alert tone="info" className="mb-6">
          Bewertungen sind im Shop ausgeschaltet.{" "}
          <Link
            href="/einstellungen/bewertungen"
            className="font-medium underline underline-offset-2"
          >
            In den Einstellungen einschalten
          </Link>
        </Alert>
      ) : null}
      {settings.enabled && settings.requestsEnabled ? (
        <Card className="mb-6 space-y-3">
          <h2 className="font-medium">Bitte um Bewertung – letzte {stats.days} Tage</h2>
          <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {[
              ["Mails verschickt", String(stats.sent)],
              ["Davon bewertet", String(stats.reviewed)],
              [
                "Rücklauf",
                stats.sent ? `${Math.round((stats.reviewed / stats.sent) * 100)} %` : "–",
              ],
              ["Abgemeldet", String(stats.optouts)],
            ].map(([label, value]) => (
              <div key={label} className="rounded-control bg-surface-2 p-3">
                <dt className="text-xs text-muted">{label}</dt>
                <dd className="font-mono text-2xl font-semibold">{value}</dd>
              </div>
            ))}
          </dl>
        </Card>
      ) : null}

      <nav aria-label="Status" className="mb-4 flex gap-2 overflow-x-auto pb-1">
        {TABS.map((t) => {
          const n = t.key === "alle" ? total : counts[t.key];
          const active = (status ?? "alle") === t.key;
          return (
            <Link
              key={t.key}
              href={tabHref(t.key)}
              aria-current={active ? "page" : undefined}
              className={cn(
                "inline-flex min-h-11 shrink-0 items-center gap-2 rounded-full border px-4 text-sm",
                active ? "border-brand bg-brand text-brand-contrast" : "border-border",
              )}
            >
              {t.label}
              <span className="tabular-nums opacity-80">{n}</span>
            </Link>
          );
        })}
        {reported > 0 || filter.reported ? (
          <Link
            href={filter.reported ? "/bewertungen" : "/bewertungen?gemeldet=1"}
            aria-current={filter.reported ? "page" : undefined}
            className={cn(
              "inline-flex min-h-11 shrink-0 items-center gap-2 rounded-full border px-4 text-sm",
              filter.reported
                ? "border-danger bg-danger text-brand-contrast"
                : "border-danger text-danger",
            )}
          >
            Gemeldet
            <span className="tabular-nums opacity-80">{reported}</span>
          </Link>
        ) : null}
      </nav>

      {total > 0 ? (
        <Card className="mb-4 space-y-4">
          <form method="get" action="/bewertungen" className="space-y-3">
            {status ? <input type="hidden" name="status" value={status} /> : null}
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <label className="block space-y-1">
                <span className="text-sm font-medium">Suche</span>
                <input
                  type="search"
                  name="q"
                  defaultValue={filter.query ?? ""}
                  placeholder="Text, Name oder E-Mail"
                  className={FIELD}
                />
              </label>
              <label className="block space-y-1">
                <span className="text-sm font-medium">Sterne</span>
                <select name="sterne" defaultValue={filter.stars ?? ""} className={FIELD}>
                  <option value="">Alle</option>
                  {[5, 4, 3, 2, 1].map((n) => (
                    <option key={n} value={n}>
                      {n} {n === 1 ? "Stern" : "Sterne"}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block space-y-1">
                <span className="text-sm font-medium">Art</span>
                <select name="art" defaultValue={search.art ?? ""} className={FIELD}>
                  <option value="">Alle</option>
                  <option value="artikel">Artikelbewertungen</option>
                  <option value="shop">Shopbewertungen</option>
                </select>
              </label>
              <label className="block space-y-1">
                <span className="text-sm font-medium">Artikel</span>
                <select name="artikel" defaultValue={filter.productId ?? ""} className={FIELD}>
                  <option value="">Alle</option>
                  {reviewed.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.title}
                    </option>
                  ))}
                </select>
              </label>
              {tags.length > 0 ? (
                <label className="block space-y-1">
                  <span className="text-sm font-medium">Schlagwort</span>
                  <select name="schlagwort" defaultValue={filter.tag ?? ""} className={FIELD}>
                    <option value="">Alle</option>
                    {tags.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </label>
              ) : null}
            </div>
            {filter.reported ? <input type="hidden" name="gemeldet" value="1" /> : null}
            <div className="flex flex-wrap gap-x-5">
              {(
                [
                  ["verifiziert", "Nur verifiziert", filter.verified],
                  ["fotos", "Nur mit Foto", filter.photos],
                  ["offen", "Noch ohne Antwort", filter.unanswered],
                ] as const
              ).map(([name, label, checked]) => (
                <label key={name} className="flex min-h-11 items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    name={name}
                    value="1"
                    defaultChecked={checked}
                    className="size-5 accent-brand"
                  />
                  {label}
                </label>
              ))}
            </div>
            <div className="flex flex-wrap gap-2">
              <button type="submit" className={buttonClass("secondary")}>
                Filtern
              </button>
              {filtered ? (
                <Link
                  href={status ? `/bewertungen?status=${status}` : "/bewertungen"}
                  className={buttonClass("ghost")}
                >
                  Filter zurücksetzen
                </Link>
              ) : null}
            </div>
          </form>
          {reviews.length > 0 ? (
            <div className="border-t border-border pt-4">
              <BulkActions tags={tags} />
            </div>
          ) : null}
        </Card>
      ) : null}

      {reviews.length === 0 ? (
        <Card className="text-center text-sm text-muted">
          {filter.reported
            ? "Keine offenen Meldungen – alles entschieden."
            : filtered
              ? "Keine Bewertungen mit diesen Filtern."
              : settings.enabled
                ? "Hier erscheinen Bewertungen, sobald Kunden sie bestätigt haben."
                : "Schalte Bewertungen oben ein – dann können Kunden auf der Produktseite bewerten."}
        </Card>
      ) : (
        <ul className="space-y-3">
          {reviews.length === 200 ? (
            <li className="text-sm text-muted">
              Gezeigt werden die neuesten 200 – ältere findest du über die Filter.
            </li>
          ) : null}
          {reviews.map((r) => (
            <li key={r.id}>
              <Card className="space-y-3">
                <div className="flex flex-wrap items-center gap-2">
                  <SelectReview id={r.id} label={`Bewertung von ${r.name} auswählen`} />
                  <span
                    className="inline-flex items-center gap-0.5 text-brand"
                    role="img"
                    aria-label={`${r.rating} von 5 Sternen`}
                  >
                    {[1, 2, 3, 4, 5].map((i) => (
                      <Star
                        key={i}
                        aria-hidden
                        className={cn("size-4", i <= r.rating ? "fill-current" : "text-border")}
                      />
                    ))}
                  </span>
                  <Badge tone={STATUS[r.status].tone}>{STATUS[r.status].label}</Badge>
                  {r.verified ? (
                    <span className="inline-flex items-center gap-1 text-xs text-success">
                      <BadgeCheck aria-hidden className="size-4" />
                      Verifizierter Kauf
                    </span>
                  ) : null}
                  {r.flag ? <Badge tone="danger">{r.flag}</Badge> : null}
                  {SOURCES[r.source] ? (
                    <span className="text-xs text-muted">
                      {r.importedFrom ? `Übernommen von ${r.importedFrom}` : SOURCES[r.source]}
                    </span>
                  ) : null}
                  {r.tags.map((t) => (
                    <Badge key={t} tone="neutral">
                      # {t}
                    </Badge>
                  ))}
                </div>
                <p className="text-sm text-muted">
                  <span className="font-medium text-text">
                    {r.productTitle ?? "Shopbewertung (Service, Versand)"}
                  </span>
                  {r.variantLabel ? ` · ${r.variantLabel}` : ""} · {r.name} ({r.email}) ·{" "}
                  {formatDate(r.createdAt)}
                </p>
                {r.title ? <p className="font-semibold">{r.title}</p> : null}
                <p className="whitespace-pre-line text-sm">{r.body}</p>
                {r.answers.length > 0 ? (
                  <dl className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
                    {r.answers.map((a) => (
                      <div key={a.questionId} className="flex gap-1">
                        <dt className="text-muted">{a.label}:</dt>
                        <dd className="font-medium">{formatReviewAnswer(a.kind, a.value)}</dd>
                      </div>
                    ))}
                  </dl>
                ) : null}
                {reports.get(r.id)?.length ? (
                  <div className="space-y-3 rounded-control border border-danger p-3">
                    <p className="text-sm font-medium text-danger">
                      {reports.get(r.id)!.length === 1
                        ? "1 offene Meldung"
                        : `${reports.get(r.id)!.length} offene Meldungen`}
                    </p>
                    <ul className="space-y-2 text-sm">
                      {reports.get(r.id)!.map((m) => (
                        <li key={m.id}>
                          <span className="font-medium">{m.reason}</span>
                          <span className="text-muted">
                            {" "}
                            · {formatDate(m.createdAt)}
                            {m.name ? ` · ${m.name}` : ""}
                            {m.hasEmail ? " · möchte Rückmeldung" : ""}
                          </span>
                          {m.details ? (
                            <p className="whitespace-pre-line text-muted">{m.details}</p>
                          ) : null}
                        </li>
                      ))}
                    </ul>
                    <ReportDecision reviewId={r.id} />
                  </div>
                ) : null}
                {r.media.length > 0 ? (
                  <ul className="flex flex-wrap gap-2">
                    {r.media.map((m) => (
                      <li key={m.id}>
                        {/* eslint-disable-next-line @next/next/no-img-element -- Vorschaubild aus dem Speicher */}
                        <img
                          src={`/media/${m.basePath}-${m.widths[0]}.webp`}
                          alt="Foto zur Bewertung"
                          className="size-20 rounded-control object-cover"
                        />
                      </li>
                    ))}
                  </ul>
                ) : null}
                {r.reply ? (
                  <div className="rounded-control border-l-4 border-brand bg-surface-2 p-3 text-sm">
                    <p className="font-medium">
                      Deine Antwort
                      {r.repliedAt ? (
                        <span className="font-normal text-muted"> · {formatDate(r.repliedAt)}</span>
                      ) : null}
                    </p>
                    <p className="mt-1 whitespace-pre-line">{r.reply}</p>
                  </div>
                ) : null}
                <div className="flex flex-wrap items-start gap-2">
                  <ModerateButtons id={r.id} status={r.status} />
                  <ReplyForm id={r.id} reply={r.reply} />
                </div>
              </Card>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
