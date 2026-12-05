"use client";

import { useActionState, useState } from "react";
import { Flag } from "lucide-react";
import { REVIEW_REPORT_DETAILS_MAX, REVIEW_REPORT_REASONS } from "@wawisys/db/reviews";
import { reportReviewAction, type ReportState } from "@/app/site/[key]/review-actions";

/** „Melden“ unter einer Bewertung (DSA Art. 16) – klappt ein kurzes Formular auf */
export function ReportReview({ reviewId }: { reviewId: string }) {
  const [open, setOpen] = useState(false);
  const [state, action, pending] = useActionState<ReportState, FormData>(reportReviewAction, {});
  const input =
    "block min-h-11 w-full rounded-control border border-border bg-surface px-3 text-base";

  if (state.ok)
    return (
      <p role="status" className="text-sm text-muted">
        Danke, deine Meldung ist angekommen. Der Shop prüft sie.
      </p>
    );
  if (!open)
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="inline-flex min-h-11 items-center gap-1 px-2 text-sm text-muted underline-offset-2 hover:underline"
      >
        <Flag aria-hidden className="size-4" />
        Melden
      </button>
    );
  return (
    <form action={action} className="w-full space-y-3 rounded-card border border-border p-4">
      <p className="font-medium">Bewertung melden</p>
      {state.error ? (
        <p role="alert" className="rounded-control border border-danger p-3 text-sm">
          {state.error}
        </p>
      ) : null}
      <input type="hidden" name="reviewId" value={reviewId} />
      <label className="block space-y-1">
        <span className="text-sm font-medium">Grund</span>
        <select name="reason" required defaultValue="" className={input}>
          <option value="" disabled>
            Bitte wählen
          </option>
          {REVIEW_REPORT_REASONS.map((r) => (
            <option key={r} value={r}>
              {r}
            </option>
          ))}
        </select>
      </label>
      <label className="block space-y-1">
        <span className="text-sm font-medium">Was genau ist das Problem? (optional)</span>
        <textarea
          name="details"
          rows={3}
          maxLength={REVIEW_REPORT_DETAILS_MAX}
          className={`${input} py-2`}
        />
      </label>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block space-y-1">
          <span className="text-sm font-medium">Name (optional)</span>
          <input name="name" maxLength={80} autoComplete="name" className={input} />
        </label>
        <label className="block space-y-1">
          <span className="text-sm font-medium">E-Mail (optional)</span>
          <input name="email" type="email" maxLength={200} autoComplete="email" className={input} />
          <span className="block text-xs text-muted">
            Dann bekommst du die Entscheidung per Mail.
          </span>
        </label>
      </div>
      <label className="flex items-start gap-3 text-sm">
        <input type="checkbox" name="truth" required className="mt-1 size-5 shrink-0" />
        <span>Ich bin überzeugt, dass meine Angaben richtig und vollständig sind.</span>
      </label>
      <div className="flex flex-wrap gap-2">
        <button
          type="submit"
          disabled={pending}
          className="shop-button inline-flex min-h-11 items-center rounded-button px-5 text-sm font-medium disabled:opacity-60"
        >
          {pending ? "Wird gesendet …" : "Meldung senden"}
        </button>
        <button
          type="button"
          onClick={() => setOpen(false)}
          className="inline-flex min-h-11 items-center rounded-button border border-border px-5 text-sm font-medium"
        >
          Abbrechen
        </button>
      </div>
    </form>
  );
}
