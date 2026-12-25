"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import { QUESTION_MAX, QUESTION_MIN, QUESTION_TERMS } from "@wawisys/db/reviews";
import { cx } from "@/lib/cx";
import { askQuestionAction, type QuestionState } from "@/app/site/[key]/review-actions";

/** „Frage stellen“ (Sprint R4): Blatt von unten auf dem Handy, Dialog am Desktop */
export function QuestionForm({
  productId,
  productTitle,
}: {
  productId: string;
  productTitle: string;
}) {
  const [open, setOpen] = useState(false);
  const [state, action, pending] = useActionState<QuestionState, FormData>(askQuestionAction, {});
  const panel = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    panel.current?.querySelector<HTMLElement>("textarea, button")?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = overflow;
    };
  }, [open]);

  const input =
    "block min-h-11 w-full rounded-control border border-border bg-surface px-3 text-base";
  const fieldError = (name: string) =>
    state.fieldErrors?.[name] ? (
      <p className="text-sm text-danger">{state.fieldErrors[name]}</p>
    ) : null;

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="shop-button inline-flex min-h-11 w-full items-center justify-center rounded-button px-5 font-medium sm:w-auto"
      >
        Frage stellen
      </button>
      {open ? (
        <div className="fixed inset-0 z-50 flex items-end justify-center md:items-center">
          <button
            type="button"
            aria-label="Schließen"
            className="absolute inset-0 bg-ink/40"
            onClick={() => setOpen(false)}
          />
          <div
            ref={panel}
            role="dialog"
            aria-modal="true"
            aria-labelledby="question-form-title"
            className="relative max-h-[92dvh] w-full max-w-lg overflow-y-auto rounded-t-card bg-surface p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] shadow-xl md:rounded-card"
          >
            <div className="mb-4 flex items-start justify-between gap-3">
              <h2 id="question-form-title" className="font-display text-xl font-semibold">
                {state.ok ? "Fast geschafft" : `Frage zu „${productTitle}“`}
              </h2>
              <button
                type="button"
                aria-label="Schließen"
                onClick={() => setOpen(false)}
                className="-mr-2 -mt-2 inline-flex size-11 shrink-0 items-center justify-center"
              >
                <X aria-hidden className="size-5" />
              </button>
            </div>
            {state.ok ? (
              <div className="space-y-4" role="status">
                <p>
                  Danke! Wir haben dir eine Mail geschickt. Bitte bestätige darin deine Frage – erst
                  dann geht sie an den Shop.
                </p>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  className="inline-flex min-h-11 items-center rounded-button border border-border px-5 text-sm font-medium"
                >
                  Schließen
                </button>
              </div>
            ) : (
              <form action={action} noValidate className="space-y-4">
                {state.error ? (
                  <p role="alert" className="rounded-control border border-danger p-3 text-sm">
                    {state.error}
                  </p>
                ) : null}
                <input type="hidden" name="productId" value={productId} />
                <label className="block space-y-1">
                  <span className="text-sm font-medium">Deine Frage</span>
                  <textarea
                    name="question"
                    required
                    minLength={QUESTION_MIN}
                    maxLength={QUESTION_MAX}
                    rows={4}
                    defaultValue={state.values?.question}
                    className={cx(input, "py-2")}
                  />
                  {fieldError("question")}
                </label>
                <div className="grid gap-4 sm:grid-cols-2">
                  <label className="block space-y-1">
                    <span className="text-sm font-medium">Name</span>
                    <input
                      name="name"
                      required
                      maxLength={80}
                      autoComplete="name"
                      defaultValue={state.values?.name}
                      className={input}
                    />
                    <span className="block text-xs text-muted">Angezeigt als „Erika M.“</span>
                    {fieldError("name")}
                  </label>
                  <label className="block space-y-1">
                    <span className="text-sm font-medium">E-Mail</span>
                    <input
                      name="email"
                      type="email"
                      required
                      maxLength={200}
                      autoComplete="email"
                      defaultValue={state.values?.email}
                      className={input}
                    />
                    <span className="block text-xs text-muted">
                      Für die Antwort. Wird nicht veröffentlicht.
                    </span>
                    {fieldError("email")}
                  </label>
                </div>
                {/* Falle für Programme – Menschen sehen das Feld nicht */}
                <div aria-hidden className="absolute -left-[9999px] h-px w-px overflow-hidden">
                  <label>
                    Website
                    <input name="website" tabIndex={-1} autoComplete="off" />
                  </label>
                </div>
                <div className="space-y-1">
                  <label className="flex items-start gap-3 text-sm">
                    <input type="checkbox" name="terms" required className="mt-1 size-5 shrink-0" />
                    <span>Ich bin einverstanden:</span>
                  </label>
                  <ul className="list-disc space-y-0.5 pl-12 text-xs text-muted">
                    {QUESTION_TERMS.map((t) => (
                      <li key={t}>{t}</li>
                    ))}
                  </ul>
                  {fieldError("terms")}
                </div>
                <button
                  type="submit"
                  disabled={pending}
                  className="shop-button flex min-h-12 w-full items-center justify-center rounded-button font-medium disabled:opacity-60"
                >
                  {pending ? "Wird gesendet …" : "Frage absenden"}
                </button>
              </form>
            )}
          </div>
        </div>
      ) : null}
    </>
  );
}
