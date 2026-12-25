"use client";

import { useEffect, useRef, useState } from "react";
import { Star, X } from "lucide-react";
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

const RATING_LABELS = ["", "Schlecht", "Mäßig", "Okay", "Gut", "Sehr gut"];

/**
 * Fotos vor dem Hochladen verkleinern (lange Kante 1600 px, JPEG) – Handyfotos haben oft 5–10 MB.
 * Kann der Browser das Bild nicht lesen, geht das Original hoch; der Server prüft ohnehin.
 */
export async function shrink(file: File): Promise<Blob> {
  try {
    const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
    const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
    if (scale === 1 && file.size < 2_000_000) return file;
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/jpeg", 0.85),
    );
    return blob ?? file;
  } catch {
    return file;
  }
}

/**
 * „Bewertung schreiben“: Blatt von unten auf dem Handy, Dialog am Desktop (Phase R1). Mit
 * `productId` null eine Shopbewertung (R4): ohne Variante, eigene Fragen und Fotos; `productTitle`
 * ist dann der Name des Shops.
 */
export function ReviewForm({
  productId,
  productTitle,
  variantLabels,
  base,
  buyersOnly,
  questions,
}: {
  productId: string | null;
  productTitle: string;
  variantLabels: string[];
  base: string;
  buyersOnly: boolean;
  /** Eigene Fragen des Händlers (R3) */
  questions: ReviewQuestionRule[];
}) {
  const shopReview = productId === null;
  const [open, setOpen] = useState(false);
  // Link für Beileger im Paket (…/produkt/x#bewertung-schreiben) öffnet nach dem Laden das Formular
  useEffect(() => {
    if (window.location.hash !== (shopReview ? "#shop-bewerten" : "#bewertung-schreiben")) return;
    const timer = setTimeout(() => setOpen(true), 0);
    return () => clearTimeout(timer);
  }, [shopReview]);
  const [rating, setRating] = useState(0);
  const [files, setFiles] = useState<File[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [sent, setSent] = useState(false);
  const [pending, setPending] = useState(false);
  const panel = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    panel.current?.querySelector<HTMLElement>("button, input")?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = overflow;
    };
  }, [open]);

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
      data.set("productId", productId ?? "shop");
      data.set("rating", String(rating));
      data.delete("photos");
      for (const file of files) data.append("photos", await shrink(file), file.name);
      const response = await fetch(`${base}/bewertung`, { method: "POST", body: data });
      const result = (await response.json().catch(() => null)) as {
        ok?: boolean;
        error?: string;
        fieldErrors?: Record<string, string>;
      } | null;
      if (response.ok && result?.ok) setSent(true);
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
  const fieldError = (name: string) =>
    fieldErrors[name] ? <p className="text-sm text-danger">{fieldErrors[name]}</p> : null;

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="shop-button inline-flex min-h-11 w-full items-center justify-center rounded-button px-5 font-medium sm:w-auto"
      >
        {shopReview ? "Shop bewerten" : "Bewertung schreiben"}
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
            aria-labelledby="review-form-title"
            className="relative max-h-[92dvh] w-full max-w-lg overflow-y-auto rounded-t-card bg-surface p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] shadow-xl md:rounded-card"
          >
            <div className="mb-4 flex items-start justify-between gap-3">
              <h2 id="review-form-title" className="font-display text-xl font-semibold">
                {sent
                  ? "Fast geschafft"
                  : shopReview
                    ? `Wie war dein Einkauf bei ${productTitle}?`
                    : `„${productTitle}“ bewerten`}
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
            {sent ? (
              <div className="space-y-4" role="status">
                <p>
                  Danke! Wir haben dir eine Mail geschickt. Bitte bestätige darin deine Bewertung –
                  erst dann wird sie veröffentlicht.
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
                <fieldset>
                  <legend className="mb-1 text-sm font-medium">Deine Bewertung</legend>
                  <div role="radiogroup" aria-label="Sterne" className="flex items-center gap-1">
                    {[1, 2, 3, 4, 5].map((value) => (
                      <button
                        key={value}
                        type="button"
                        role="radio"
                        aria-checked={rating === value}
                        aria-label={`${value} ${value === 1 ? "Stern" : "Sterne"} – ${RATING_LABELS[value]}`}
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
                    <span className="ml-2 text-sm text-muted">{RATING_LABELS[rating]}</span>
                  </div>
                  {fieldError("rating")}
                </fieldset>
                {!shopReview && variantLabels.length > 1 ? (
                  <label className="block space-y-1">
                    <span className="text-sm font-medium">Variante (optional)</span>
                    <select name="variantLabel" className={input} defaultValue="">
                      <option value="">Keine Angabe</option>
                      {variantLabels.map((l) => (
                        <option key={l} value={l}>
                          {l}
                        </option>
                      ))}
                    </select>
                  </label>
                ) : null}
                <label className="block space-y-1">
                  <span className="text-sm font-medium">Überschrift (optional)</span>
                  <input name="title" maxLength={REVIEW_TITLE_MAX} className={input} />
                </label>
                <label className="block space-y-1">
                  <span className="text-sm font-medium">
                    {shopReview ? "Deine Erfahrung mit Service und Versand" : "Deine Erfahrung"}
                  </span>
                  <textarea
                    name="body"
                    required
                    minLength={REVIEW_BODY_MIN}
                    maxLength={REVIEW_BODY_MAX}
                    rows={5}
                    className={cx(input, "py-2")}
                  />
                  {fieldError("body")}
                </label>
                <QuestionFields questions={questions} errors={fieldErrors} idPrefix="review" />
                {shopReview ? null : (
                  <div className="space-y-1">
                    <label htmlFor="review-photos" className="text-sm font-medium">
                      Fotos (optional, bis {MAX_REVIEW_PHOTOS})
                    </label>
                    <input
                      id="review-photos"
                      type="file"
                      accept="image/jpeg,image/png,image/webp,image/avif"
                      multiple
                      onChange={(e) => {
                        const picked = [...(e.target.files ?? [])].slice(0, MAX_REVIEW_PHOTOS);
                        setFiles(picked);
                      }}
                      className="block min-h-11 w-full text-sm file:mr-3 file:min-h-11 file:rounded-button file:border file:border-border file:bg-surface file:px-4 file:text-sm file:font-medium"
                    />
                    {files.length > 0 ? (
                      <p className="text-xs text-muted">
                        {files.length === 1 ? "1 Foto" : `${files.length} Fotos`} ausgewählt
                      </p>
                    ) : null}
                    {fieldError("photos")}
                  </div>
                )}
                <div className="grid gap-4 sm:grid-cols-2">
                  <label className="block space-y-1">
                    <span className="text-sm font-medium">Name</span>
                    <input
                      name="name"
                      required
                      maxLength={80}
                      autoComplete="name"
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
                      className={input}
                    />
                    <span className="block text-xs text-muted">
                      {buyersOnly ? "Die Adresse deiner Bestellung. " : ""}Wird nicht
                      veröffentlicht.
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
                  className="shop-button flex min-h-12 w-full items-center justify-center rounded-button font-medium disabled:opacity-60"
                >
                  {pending ? "Wird gesendet …" : "Bewertung absenden"}
                </button>
              </form>
            )}
          </div>
        </div>
      ) : null}
    </>
  );
}
