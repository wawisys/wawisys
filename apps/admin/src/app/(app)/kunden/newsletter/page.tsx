import type { Metadata } from "next";
import Link from "next/link";
import { Download, Search, Send, Trash2 } from "lucide-react";
import {
  listNewsletterSubscribers,
  NEWSLETTER_PENDING_DAYS,
  NEWSLETTER_PRIVACY_TEXT,
  NEWSLETTER_STATUS,
  newsletterCounts,
  withTenant,
  type NewsletterStatus,
} from "@wawisys/db";
import { Badge, buttonClass, Card, Input, type BadgeTone } from "@wawisys/ui";
import { ConfirmButton } from "@/components/confirm-button";
import { PageHeader } from "@/components/page-header";
import { SectionTabs } from "@/components/section-tabs";
import { db } from "@/lib/db";
import { allowed, requirePermission } from "@/lib/session";
import { deleteNewsletterAction } from "./actions";

export const metadata: Metadata = { title: "Newsletter" };

const TONE: Record<NewsletterStatus, BadgeTone> = {
  pending: "warning",
  subscribed: "brand",
  unsubscribed: "neutral",
};

const isStatus = (s: string | undefined): s is NewsletterStatus =>
  Boolean(s && Object.hasOwn(NEWSLETTER_STATUS, s));

const date = (d: Date | null) =>
  d ? d.toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit", year: "numeric" }) : "";

/** Newsletter-Abonnenten (W4, docs/NEWSLETTER.md): Anmeldung im Shop mit Double-Opt-in */
export default async function NewsletterPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; status?: string }>;
}) {
  const context = await requirePermission("customers:read");
  const { q, status } = await searchParams;
  const filter = { q: q ?? null, status: isStatus(status) ? status : null };
  const [rows, counts] = await withTenant(db, context.tenant.tenantId, async (tx) => [
    await listNewsletterSubscribers(tx, filter),
    await newsletterCounts(tx),
  ]);
  const canWrite = allowed(context, "customers:write");
  const link = (s: NewsletterStatus | null) =>
    `/kunden/newsletter?${new URLSearchParams({ ...(s ? { status: s } : {}), ...(q ? { q } : {}) })}`;

  return (
    <>
      <SectionTabs section="kunden" current="newsletter" />
      <PageHeader title="Newsletter">
        <div className="flex flex-wrap gap-2">
          {allowed(context, "customers:export") && counts.subscribed > 0 ? (
            <a href="/kunden/newsletter/export" className={buttonClass("secondary")} download>
              <Download aria-hidden className="size-4" />
              Angemeldete exportieren
            </a>
          ) : null}
          {allowed(context, "newsletter:send") ? (
            <Link href="/kunden/newsletter/versand" className={buttonClass("primary")}>
              <Send aria-hidden className="size-4" />
              Newsletter versenden
            </Link>
          ) : null}
        </div>
      </PageHeader>
      <p className="mb-4 text-sm text-muted">
        Anmeldungen kommen über den Abschnitt „Newsletter“ im Shop (Shop gestalten → Seiten
        gestalten). Wer sich anmeldet, bekommt eine Mail mit Bestätigungslink (Double-Opt-in); erst
        dann gilt die Adresse als angemeldet. Unbestätigte Anmeldungen löschen wir nach{" "}
        {NEWSLETTER_PENDING_DAYS} Tagen. Abgemeldete bleiben als Nachweis stehen.
      </p>

      <details className="mb-4 rounded-card border border-border bg-surface px-4 py-3 text-sm">
        <summary className="flex min-h-11 cursor-pointer items-center font-medium">
          Baustein für deine Datenschutzerklärung
        </summary>
        <p className="mb-2 text-muted">
          Übernimm diesen Text unter Einstellungen → Rechtstexte in deine Datenschutzerklärung und
          lass ihn bei Bedarf prüfen.
        </p>
        <textarea
          readOnly
          rows={12}
          value={NEWSLETTER_PRIVACY_TEXT}
          aria-label="Baustein Newsletter für die Datenschutzerklärung"
          className="w-full rounded-control border border-border bg-bg p-3 font-mono text-xs"
        />
      </details>

      <form className="mb-4 flex gap-2" role="search">
        <div className="relative flex-1">
          <Search
            aria-hidden
            className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted"
          />
          <Input
            name="q"
            type="search"
            defaultValue={q}
            placeholder="E-Mail-Adresse"
            aria-label="Abonnenten suchen"
            className="pl-9"
          />
        </div>
        {filter.status ? <input type="hidden" name="status" value={filter.status} /> : null}
        <button type="submit" className={buttonClass("secondary")}>
          Suchen
        </button>
      </form>
      <div className="mb-4 flex flex-wrap gap-2">
        <Link
          href={link(null)}
          aria-current={filter.status ? undefined : "page"}
          className={buttonClass(filter.status ? "secondary" : "primary")}
        >
          Alle
        </Link>
        {(Object.keys(NEWSLETTER_STATUS) as NewsletterStatus[]).map((s) => (
          <Link
            key={s}
            href={link(s)}
            aria-current={filter.status === s ? "page" : undefined}
            className={buttonClass(filter.status === s ? "primary" : "secondary")}
          >
            {NEWSLETTER_STATUS[s]} ({counts[s]})
          </Link>
        ))}
      </div>

      {rows.length === 0 ? (
        <Card className="space-y-2 text-center">
          <p className="font-medium">
            {q || filter.status ? "Keine Treffer" : "Noch keine Anmeldungen"}
          </p>
          <p className="text-sm text-muted">
            Füge auf der Startseite oder im Fußbereich den Abschnitt „Newsletter“ ein.
          </p>
        </Card>
      ) : (
        <Card className="p-0">
          <ul className="divide-y divide-border">
            {rows.map((r) => {
              const s = r.status as NewsletterStatus;
              return (
                <li key={r.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="break-all font-medium">{r.email}</span>
                      <Badge tone={TONE[s]}>{NEWSLETTER_STATUS[s]}</Badge>
                    </div>
                    <p className="text-sm text-muted">
                      Angemeldet {date(r.createdAt)}
                      {r.confirmedAt ? ` · bestätigt ${date(r.confirmedAt)}` : ""}
                      {r.unsubscribedAt ? ` · abgemeldet ${date(r.unsubscribedAt)}` : ""}
                      {r.source ? ` · über ${r.source}` : ""}
                    </p>
                  </div>
                  {canWrite ? (
                    <form action={deleteNewsletterAction}>
                      <input type="hidden" name="id" value={r.id} />
                      <ConfirmButton
                        variant="ghost"
                        aria-label={`${r.email} löschen`}
                        title="Löschen – die Adresse kann sich danach neu anmelden"
                        question={`${r.email} löschen? Der Nachweis der Einwilligung geht damit verloren.`}
                      >
                        <Trash2 aria-hidden className="size-4" />
                      </ConfirmButton>
                    </form>
                  ) : null}
                </li>
              );
            })}
          </ul>
          {rows.length >= 200 ? (
            <p className="border-t border-border px-4 py-3 text-sm text-muted">
              Es werden die neuesten 200 gezeigt – such nach einer Adresse, um ältere zu finden.
            </p>
          ) : null}
        </Card>
      )}
    </>
  );
}
