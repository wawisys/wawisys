import type { Metadata } from "next";
import Link from "next/link";
import { z } from "zod";
import {
  getReviewSettings,
  listQuestions,
  questionStatusCounts,
  schema,
  withTenant,
  type QuestionStatus,
} from "@wawisys/db";
import { Alert, Badge, buttonClass, Card, cn } from "@wawisys/ui";
import { PageHeader } from "@/components/page-header";
import { db } from "@/lib/db";
import { shopUrl } from "@/lib/urls";
import { requirePermission } from "@/lib/session";
import { AnswerForm, QuestionModeration } from "./question-controls";

export const metadata: Metadata = { title: "Kundenfragen" };

/*
 * Kundenfragen zum Artikel (Sprint R4): offene zuerst. Im Shop erscheinen Fragen erst mit
 * Antwort; die Antwort geht per Mail an die Person, die gefragt hat.
 */

const TABS: { key: QuestionStatus | "alle"; label: string }[] = [
  { key: "open", label: "Offen" },
  { key: "answered", label: "Beantwortet" },
  { key: "hidden", label: "Verborgen" },
  { key: "alle", label: "Alle" },
];

const STATUS = {
  open: { label: "Offen", tone: "warning" },
  answered: { label: "Im Shop", tone: "brand" },
  hidden: { label: "Verborgen", tone: "neutral" },
} as const;

const formatDate = (d: Date) =>
  d.toLocaleString("de-DE", { dateStyle: "medium", timeStyle: "short", timeZone: "Europe/Berlin" });

type Search = { status?: string; q?: string; artikel?: string };

export default async function CustomerQuestionsPage({
  searchParams,
}: {
  searchParams: Promise<Search>;
}) {
  const { tenant } = await requirePermission("reviews:write");
  const search = await searchParams;
  // Ohne Angabe: offene, sobald es welche gibt
  const chosen = TABS.find((t) => t.key === search.status)?.key;
  const query = search.q?.trim().slice(0, 100) || undefined;
  const productId = z.uuid().safeParse(search.artikel).data;
  const { settings, counts, questions, status, slug } = await withTenant(
    db,
    tenant.tenantId,
    async (tx) => {
      const counts = await questionStatusCounts(tx);
      const status = chosen ?? (counts.open > 0 ? "open" : "alle");
      const [shop] = await tx.select({ slug: schema.shops.slug }).from(schema.shops).limit(1);
      return {
        settings: await getReviewSettings(tx),
        counts,
        status,
        slug: shop?.slug ?? null,
        questions: await listQuestions(tx, {
          status: status === "alle" ? undefined : status,
          productId,
          query,
        }),
      };
    },
  );
  const total = counts.open + counts.answered + counts.hidden;
  const tabHref = (key: string) => {
    const q = new URLSearchParams();
    q.set("status", key);
    if (query) q.set("q", query);
    return `/bewertungen/kundenfragen?${q.toString()}`;
  };

  return (
    <>
      <PageHeader title="Kundenfragen" />
      <p className="mb-4 text-sm text-muted">
        Fragen, die Kundinnen und Kunden auf der Produktseite stellen. Sie erscheinen im Shop erst
        mit deiner Antwort; die Antwort geht auch per Mail an die Person, die gefragt hat.
      </p>
      {!settings.enabled ? (
        <Alert tone="info" className="mb-6">
          Bewertungen und Fragen sind im Shop ausgeschaltet.{" "}
          <Link
            href="/einstellungen/bewertungen"
            className="font-medium underline underline-offset-2"
          >
            In den Einstellungen einschalten
          </Link>
        </Alert>
      ) : null}

      <nav aria-label="Status" className="mb-4 flex gap-2 overflow-x-auto pb-1">
        {TABS.map((t) => {
          const n = t.key === "alle" ? total : counts[t.key];
          const active = status === t.key;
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
      </nav>

      {total > 0 ? (
        <Card className="mb-4">
          <form method="get" action="/bewertungen/kundenfragen" className="flex flex-wrap gap-2">
            <input type="hidden" name="status" value={status} />
            <label className="block min-w-0 flex-1 space-y-1">
              <span className="text-sm font-medium">Suche</span>
              <input
                type="search"
                name="q"
                defaultValue={query ?? ""}
                placeholder="Frage, Antwort, Name oder E-Mail"
                className="block min-h-11 w-full rounded-control border border-border bg-surface px-3 text-base sm:text-sm"
              />
            </label>
            <div className="flex items-end gap-2">
              <button type="submit" className={buttonClass("secondary")}>
                Suchen
              </button>
              {query || productId ? (
                <Link href={tabHref(status)} className={buttonClass("ghost")}>
                  Zurücksetzen
                </Link>
              ) : null}
            </div>
          </form>
        </Card>
      ) : null}

      {questions.length === 0 ? (
        <Card className="text-center text-sm text-muted">
          {total === 0
            ? "Noch keine Fragen. Kunden stellen sie auf der Produktseite unter „Bewertungen“ → „Fragen“."
            : "Keine Fragen mit dieser Auswahl."}
        </Card>
      ) : (
        <ul className="space-y-3">
          {questions.map((q) => (
            <li key={q.id}>
              <Card className="space-y-3">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge tone={STATUS[q.status].tone}>{STATUS[q.status].label}</Badge>
                  {q.flag ? <Badge tone="danger">{q.flag}</Badge> : null}
                  <span className="text-sm text-muted">
                    {slug ? (
                      <a
                        href={`${shopUrl(slug)}/produkt/${q.productSlug}?reiter=fragen#bewertungen`}
                        target="_blank"
                        rel="noopener"
                        className="font-medium text-text underline-offset-2 hover:underline"
                      >
                        {q.productTitle}
                      </a>
                    ) : (
                      <span className="font-medium text-text">{q.productTitle}</span>
                    )}{" "}
                    · {q.name} ({q.email}) · {formatDate(q.createdAt)}
                  </span>
                </div>
                <p className="whitespace-pre-line font-medium">{q.question}</p>
                {q.answer && q.answeredAt ? (
                  <div className="rounded-control border-l-4 border-brand bg-surface-2 p-3 text-sm">
                    <p className="font-medium">
                      Deine Antwort
                      <span className="font-normal text-muted"> · {formatDate(q.answeredAt)}</span>
                    </p>
                    <p className="mt-1 whitespace-pre-line">{q.answer}</p>
                  </div>
                ) : null}
                {q.status !== "hidden" ? <AnswerForm id={q.id} answer={q.answer} /> : null}
                <div className="border-t border-border pt-3">
                  <QuestionModeration id={q.id} status={q.status} />
                </div>
              </Card>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
