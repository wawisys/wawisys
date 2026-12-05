"use client";

import { useActionState, useState } from "react";
import { REVIEW_QUESTION_KINDS, type ReviewQuestionKind } from "@wawisys/db/reviews";
import { Alert, Button } from "@wawisys/ui";
import type { FormState } from "../../../(auth)/actions";
import { saveQuestionAction } from "./actions";

const field =
  "block min-h-11 w-full rounded-control border border-border bg-surface px-3 text-base sm:text-sm";

export interface QuestionValues {
  id: string;
  kind: ReviewQuestionKind;
  label: string;
  options: string[];
  required: boolean;
  active: boolean;
  position: number;
  categoryIds: string[];
}

/** Eigene Frage anlegen oder ändern */
export function QuestionForm({
  question,
  categories,
}: {
  question: QuestionValues | null;
  categories: { id: string; name: string }[];
}) {
  const [state, action, pending] = useActionState<FormState, FormData>(saveQuestionAction, {});
  const [kind, setKind] = useState<ReviewQuestionKind>(question?.kind ?? "choice");
  const prefix = question?.id ?? "neu";
  return (
    <form action={action} className="space-y-4">
      {state.error ? <Alert tone="danger">{state.error}</Alert> : null}
      {state.notice ? <Alert tone="success">{state.notice}</Alert> : null}
      <input type="hidden" name="id" value={question?.id ?? ""} />
      <div className="grid gap-4 sm:grid-cols-[1fr_12rem]">
        <label className="block space-y-1">
          <span className="text-sm font-medium">Frage</span>
          <input
            name="label"
            required
            maxLength={80}
            defaultValue={question?.label ?? ""}
            placeholder="z. B. Wie fällt die Größe aus?"
            className={field}
          />
        </label>
        <label className="block space-y-1">
          <span className="text-sm font-medium">Art</span>
          <select
            name="kind"
            value={kind}
            onChange={(e) => setKind(e.target.value as ReviewQuestionKind)}
            className={field}
          >
            {(Object.entries(REVIEW_QUESTION_KINDS) as [ReviewQuestionKind, string][]).map(
              ([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ),
            )}
          </select>
        </label>
      </div>
      {kind === "choice" ? (
        <label className="block space-y-1">
          <span className="text-sm font-medium">Antworten – eine je Zeile (2 bis 8)</span>
          <textarea
            name="options"
            rows={4}
            defaultValue={question?.options.join("\n") ?? ""}
            placeholder={"Zu klein\nPasst genau\nZu groß"}
            className="block w-full rounded-control border border-border bg-surface px-3 py-2 text-base sm:text-sm"
          />
          <span className="block text-xs text-muted">
            Kunden können im Shop nach diesen Antworten filtern.
          </span>
        </label>
      ) : null}
      {categories.length > 0 ? (
        <fieldset className="space-y-1">
          <legend className="text-sm font-medium">Nur für diese Kategorien</legend>
          <p className="text-xs text-muted">Keine gewählt = für alle Artikel.</p>
          <div className="flex flex-wrap gap-x-4">
            {categories.map((c) => (
              <label key={c.id} className="flex min-h-11 items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  name="categoryIds"
                  value={c.id}
                  defaultChecked={question?.categoryIds.includes(c.id)}
                  className="size-5 accent-brand"
                />
                {c.name}
              </label>
            ))}
          </div>
        </fieldset>
      ) : null}
      <div className="flex flex-wrap items-end gap-x-5 gap-y-2">
        <label className="flex min-h-11 items-center gap-2 text-sm">
          <input
            type="checkbox"
            name="required"
            defaultChecked={question?.required ?? false}
            className="size-5 accent-brand"
          />
          Pflichtfrage
        </label>
        <label className="flex min-h-11 items-center gap-2 text-sm">
          <input
            type="checkbox"
            name="active"
            defaultChecked={question?.active ?? true}
            className="size-5 accent-brand"
          />
          Im Formular zeigen
        </label>
        <label className="block w-28 space-y-1">
          <span className="text-sm font-medium">Reihenfolge</span>
          <input
            id={`${prefix}-position`}
            name="position"
            inputMode="numeric"
            defaultValue={question?.position ?? 0}
            className={field}
          />
        </label>
      </div>
      <Button type="submit" disabled={pending} className="w-full sm:w-auto">
        {question ? "Speichern" : "Frage anlegen"}
      </Button>
    </form>
  );
}
