"use client";

import { useActionState, useState } from "react";
import { Alert, Button } from "@wawisys/ui";
import type { FormState } from "../../../(auth)/actions";
import { ConfirmButton } from "@/components/confirm-button";
import { answerQuestionAction, moderateQuestionAction } from "./actions";

/** Sachliche Gründe zum Verbergen einer Frage */
const HIDE_REASONS = [
  "Werbung oder Spam",
  "Beleidigung oder Hassrede",
  "Persönliche Daten",
  "Kein Bezug zum Artikel",
  "Frage zu einer Bestellung (per Mail beantwortet)",
  "Auf Wunsch der Person entfernt",
] as const;

const field =
  "block min-h-11 w-full rounded-control border border-border bg-surface px-3 text-base sm:text-sm";

/** Antwort schreiben, ändern oder entfernen */
export function AnswerForm({ id, answer }: { id: string; answer: string | null }) {
  const [state, action, pending] = useActionState<FormState, FormData>(answerQuestionAction, {});
  // Ohne Antwort gleich offen; sonst ab dem Klick, bis ein Speichern ohne Fehler zurückkommt
  const [openedWith, setOpenedWith] = useState<FormState | null>(answer ? null : {});
  const open = openedWith !== null && (state === openedWith || Boolean(state.error) || !answer);
  if (!open)
    return (
      <div className="space-y-2">
        {state.notice ? <Alert tone="success">{state.notice}</Alert> : null}
        <Button variant="secondary" onClick={() => setOpenedWith(state)}>
          Antwort bearbeiten
        </Button>
      </div>
    );
  return (
    <form action={action} className="space-y-2">
      {state.error ? <Alert tone="danger">{state.error}</Alert> : null}
      {state.notice && !answer ? <Alert tone="success">{state.notice}</Alert> : null}
      <input type="hidden" name="id" value={id} />
      <label className="block space-y-1">
        <span className="text-sm font-medium">Antwort (im Shop beim Artikel sichtbar)</span>
        <textarea
          name="answer"
          rows={4}
          maxLength={2000}
          defaultValue={answer ?? ""}
          className="block w-full rounded-control border border-border bg-surface px-3 py-2 text-base sm:text-sm"
        />
        <span className="block text-xs text-muted">
          {answer
            ? "Leer speichern entfernt die Antwort – dann ist die Frage nicht mehr im Shop."
            : "Mit der Antwort erscheint die Frage im Shop."}
        </span>
      </label>
      {answer ? null : (
        <label className="flex min-h-11 items-center gap-3 text-sm">
          <input type="checkbox" name="notify" defaultChecked className="size-5 accent-brand" />
          Antwort per Mail an die Person schicken
        </label>
      )}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={pending}>
          {answer ? "Antwort speichern" : "Antworten"}
        </Button>
        {answer ? (
          <Button variant="secondary" onClick={() => setOpenedWith(null)}>
            Abbrechen
          </Button>
        ) : null}
      </div>
    </form>
  );
}

/** Verbergen mit Grund, wieder zeigen, löschen */
export function QuestionModeration({ id, status }: { id: string; status: string }) {
  const [state, action, pending] = useActionState<FormState, FormData>(moderateQuestionAction, {});
  const [hiding, setHiding] = useState(false);
  return (
    <div className="space-y-2">
      {state.error ? <Alert tone="danger">{state.error}</Alert> : null}
      <div className="flex flex-wrap gap-2">
        {status === "hidden" ? (
          <form action={action}>
            <input type="hidden" name="id" value={id} />
            <input type="hidden" name="action" value="restore" />
            <Button type="submit" variant="secondary" disabled={pending}>
              Wieder zeigen
            </Button>
          </form>
        ) : !hiding ? (
          <Button variant="secondary" onClick={() => setHiding(true)}>
            Verbergen …
          </Button>
        ) : null}
        <form action={action}>
          <input type="hidden" name="id" value={id} />
          <input type="hidden" name="action" value="delete" />
          <ConfirmButton
            variant="ghost"
            disabled={pending}
            question="Frage endgültig löschen? Das lässt sich nicht rückgängig machen."
          >
            Löschen
          </ConfirmButton>
        </form>
      </div>
      {hiding ? (
        <form action={action} className="flex flex-wrap items-end gap-2">
          <input type="hidden" name="id" value={id} />
          <input type="hidden" name="action" value="hide" />
          <label className="block min-w-0 flex-1 space-y-1">
            <span className="text-sm font-medium">Grund</span>
            <select name="reason" required defaultValue="" className={field}>
              <option value="" disabled>
                Bitte wählen
              </option>
              {HIDE_REASONS.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
          </label>
          <Button type="submit" variant="secondary" disabled={pending}>
            Verbergen
          </Button>
          <Button variant="secondary" onClick={() => setHiding(false)}>
            Abbrechen
          </Button>
        </form>
      ) : null}
    </div>
  );
}
