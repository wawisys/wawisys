import type { Metadata } from "next";
import Link from "next/link";
import { asc, listReviewQuestions, REVIEW_QUESTION_KINDS, schema, withTenant } from "@wawisys/db";
import { Badge, buttonClass, Card } from "@wawisys/ui";
import { PageHeader } from "@/components/page-header";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/session";
import { deleteQuestionAction } from "./actions";
import { QuestionForm } from "./question-form";

export const metadata: Metadata = { title: "Eigene Fragen" };

/** Eigene Fragen im Bewertungsformular (R3), z. B. Passform oder Weiterempfehlung */
export default async function ReviewQuestionsPage() {
  const { tenant } = await requirePermission("reviews:write");
  const { questions, categories } = await withTenant(db, tenant.tenantId, async (tx) => ({
    questions: await listReviewQuestions(tx),
    categories: await tx
      .select({ id: schema.categories.id, name: schema.categories.name })
      .from(schema.categories)
      .orderBy(asc(schema.categories.position), asc(schema.categories.name)),
  }));
  const categoryName = new Map(categories.map((c) => [c.id, c.name]));
  return (
    <>
      <Link
        href="/einstellungen/bewertungen"
        className="mb-2 inline-flex min-h-11 items-center text-sm text-muted"
      >
        ← Einstellungen der Bewertungen
      </Link>
      <PageHeader title="Eigene Fragen" />
      <p className="mb-4 text-sm text-muted">
        Zusätzliche Fragen im Bewertungsformular, z. B. „Wie fällt die Größe aus?“. Die Antworten
        stehen an der Bewertung; nach Antworten auf Auswahl-Fragen kann man im Shop filtern.
      </p>
      <ul className="mb-6 space-y-3">
        {questions.map((q) => (
          <li key={q.id}>
            <Card className="space-y-3">
              <details>
                <summary className="flex min-h-11 cursor-pointer flex-wrap items-center gap-2">
                  <span className="font-medium">{q.label}</span>
                  <Badge tone="neutral">{REVIEW_QUESTION_KINDS[q.kind]}</Badge>
                  {q.required ? <Badge tone="warning">Pflicht</Badge> : null}
                  {!q.active ? <Badge tone="neutral">Ausgeblendet</Badge> : null}
                  <span className="text-xs text-muted">
                    {q.categoryIds.length
                      ? q.categoryIds.map((id) => categoryName.get(id) ?? "?").join(", ")
                      : "Alle Artikel"}
                  </span>
                </summary>
                <div className="mt-4 space-y-4 border-t border-border pt-4">
                  <QuestionForm
                    question={{
                      id: q.id,
                      kind: q.kind,
                      label: q.label,
                      options: q.options,
                      required: q.required,
                      active: q.active,
                      position: q.position,
                      categoryIds: q.categoryIds,
                    }}
                    categories={categories}
                  />
                  <form action={deleteQuestionAction}>
                    <input type="hidden" name="id" value={q.id} />
                    <button type="submit" className={buttonClass("ghost", "text-danger")}>
                      Frage löschen (auch alle Antworten darauf)
                    </button>
                  </form>
                </div>
              </details>
            </Card>
          </li>
        ))}
      </ul>
      <Card className="space-y-3">
        <h2 className="font-medium">Neue Frage</h2>
        <QuestionForm question={null} categories={categories} />
      </Card>
    </>
  );
}
