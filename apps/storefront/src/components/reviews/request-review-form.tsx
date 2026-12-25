"use client";

import { useState } from "react";
import { Star } from "lucide-react";
import {
  MAX_REVIEW_PHOTOS,
  REVIEW_BODY_MAX,
  REVIEW_BODY_MIN,
  REVIEW_TERMS,
  REVIEW_TITLE_MAX,
  SHOP_REVIEW_TERMS,
  type ReviewQuestionRule,
} from "@wawisys/db/reviews";
import { cx } from "@/lib/cx";
import { QuestionFields } from "./question-fields";
import { shrink } from "./review-form";

/**
 * Ein Artikel auf der Seite aus der Bitte um Bewertung (R2): direkt im Seitenfluss, ohne E-Mail –
 * die Adresse kennt der Link. Danach Dank und ggf. der Dankeschön-Code. Mit `productId` null die
 * freiwillige Shopbewertung (R4): ohne Fotos und eigene Fragen.
 */
export function RequestReviewForm({
  token,
  productId,
  name,
  base,
  questions,
}: {
  token: string;
  productId: string | null;
  name: string;
  base: string;
  questions: ReviewQuestionRule[];
}) {
  const shopReview = productId === null;
  const key = productId ?? "shop";
  const [rating, setRating] = useState(0);
  const [files, setFiles] = useState<File[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [pending, setPending] = useState(false);
  const [done, setDone] = useState<{ published: boolean; thanksCode: string | null } | null>(null);

  if (done) {
    return (
      <div role="status" className="space-y-2 rounded-control bg-surface-2 p-4 text-sm">
        <p className="font-medium">
          Danke für deine Bewertung!{" "}
          {done.published
            ? "Sie ist jetzt im Shop zu sehen."
            : "Sie erscheint nach einer kurzen Prüfung."}
        </p>
        {done.thanksCode ? (
          <p>
            Als Dankeschön: Mit dem Code{" "}
            <span className="rounded-control bg-surface px-2 py-1 font-mono font-semibold">
              {done.thanksCode}
            </span>{" "}
            bekommst du einen Rabatt auf deine nächste Bestellung.
          </p>
        ) : null}
      </div>
    );
  }

  const submit = async (form: HTMLFormElement) => {
    setError(null);
    setFieldErrors({});
    if (rating === 0) {
      setFieldErrors({ rating: "Bitte wähle 1 bis 5 Sterne." });
      return;
    }
    setPending(true);
    try {
      const data = new FormData(form);
      data.set("productId", key);
      data.set("rating", String(rating));
      data.set("requestToken", token);
      data.delete("photos");
      for (const file of files) data.append("photos", await shrink(file), file.name);
      const response = await fetch(`${base}/bewertung`, { method: "POST", body: data });
      const result = (await response.json().catch(() => null)) as {
        ok?: boolean;
        published?: boolean;
        thanksCode?: string | null;
        error?: string;
        fieldErrors?: Record<string, string>;
      } | null;
      if (response.ok && result?.ok)
        setDone({ published: Boolean(result.published), thanksCode: result.thanksCode ?? null });
      else {
        setError(result?.error ?? "Das hat nicht geklappt. Bitte versuche es noch einmal.");
        setFieldErrors(result?.fieldErrors ?? {});
      }
    } catch {
      setError("Keine Verbindung. Bitte versuche es noch einmal.");
    } finally {
      setPending(false);
    }
  };

  const input =
    "block min-h-11 w-full rounded-control border border-border bg-surface px-3 text-base";
  const fieldError = (key: string) =>
    fieldErrors[key] ? <p className="text-sm text-danger">{fieldErrors[key]}</p> : null;

  return (
    <form
      noValidate
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        void submit(e.currentTarget);
      }}
    >
      {error ? (
        <p role="alert" className="rounded-control border border-danger p-3 text-sm">
          {error}
        </p>
      ) : null}
      <div>
        <div role="radiogroup" aria-label="Sterne" className="flex items-center gap-1">
          {[1, 2, 3, 4, 5].map((value) => (
            <button
              key={value}
              type="button"
              role="radio"
              aria-checked={rating === value}
              aria-label={`${value} ${value === 1 ? "Stern" : "Sterne"}`}
              onClick={() => setRating(value)}
              className="inline-flex size-11 items-center justify-center"
            >
              <Star
                aria-hidden
                className={cx(
                  "size-8",
                  value <= rating ? "fill-current text-brand" : "text-border",
                )}
              />
            </button>
          ))}
        </div>
        {fieldError("rating")}
      </div>
      <label className="block space-y-1">
        <span className="text-sm font-medium">Überschrift (optional)</span>
        <input name="title" maxLength={REVIEW_TITLE_MAX} className={input} />
      </label>
      <label className="block space-y-1">
        <span className="text-sm font-medium">
          {shopReview ? "Wie waren Service und Versand?" : "Deine Erfahrung"}
        </span>
        <textarea
          name="body"
          minLength={REVIEW_BODY_MIN}
          maxLength={REVIEW_BODY_MAX}
          rows={4}
          className={cx(input, "py-2")}
        />
        {fieldError("body")}
      </label>
      <QuestionFields questions={questions} errors={fieldErrors} idPrefix={key} />
      {shopReview ? null : (
        <div className="space-y-1">
          <label htmlFor={`photos-${key}`} className="text-sm font-medium">
            Fotos (optional, bis {MAX_REVIEW_PHOTOS})
          </label>
          <input
            id={`photos-${key}`}
            type="file"
            accept="image/jpeg,image/png,image/webp,image/avif"
            multiple
            onChange={(e) => setFiles([...(e.target.files ?? [])].slice(0, MAX_REVIEW_PHOTOS))}
            className="block min-h-11 w-full text-sm file:mr-3 file:min-h-11 file:rounded-button file:border file:border-border file:bg-surface file:px-4 file:text-sm file:font-medium"
          />
          {fieldError("photos")}
        </div>
      )}
      <label className="block space-y-1">
        <span className="text-sm font-medium">Name</span>
        <input
          name="name"
          defaultValue={name}
          maxLength={80}
          autoComplete="name"
          className={input}
        />
        <span className="block text-xs text-muted">Angezeigt als „Erika M.“</span>
        {fieldError("name")}
      </label>
      <div aria-hidden className="absolute -left-[9999px] h-px w-px overflow-hidden">
        <label>
          Website
          <input name="website" tabIndex={-1} autoComplete="off" />
        </label>
      </div>
      <div className="space-y-1">
        <label className="flex items-start gap-3 text-sm">
          <input type="checkbox" name="terms" className="mt-1 size-5 shrink-0" />
          <span>Ich stimme den Nutzungsbedingungen für Bewertungen zu:</span>
        </label>
        <ul className="list-disc space-y-0.5 pl-12 text-xs text-muted">
          {(shopReview ? SHOP_REVIEW_TERMS : REVIEW_TERMS).map((t) => (
            <li key={t}>{t}</li>
          ))}
        </ul>
        {fieldError("terms")}
      </div>
      <button
        type="submit"
        disabled={pending}
        className="shop-button flex min-h-12 w-full items-center justify-center rounded-button font-medium disabled:opacity-60 sm:w-auto sm:px-8"
      >
        {pending ? "Wird gesendet …" : "Bewertung absenden"}
      </button>
    </form>
  );
}
