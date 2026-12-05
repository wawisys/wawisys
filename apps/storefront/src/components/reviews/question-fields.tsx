import { answerField, REVIEW_ANSWER_TEXT_MAX, type ReviewQuestionRule } from "@wawisys/db/reviews";

/** Eigene Fragen des Händlers im Bewertungsformular (R3): Auswahl, Skala 0–10, kurzer Text */
export function QuestionFields({
  questions,
  errors,
  idPrefix,
}: {
  questions: ReviewQuestionRule[];
  errors: Record<string, string>;
  /** Eindeutig je Formular (mehrere Formulare auf einer Seite) */
  idPrefix: string;
}) {
  const input =
    "block min-h-11 w-full rounded-control border border-border bg-surface px-3 text-base";
  return (
    <>
      {questions.map((q) => {
        const name = answerField(q.id);
        const label = `${q.label}${q.required ? "" : " (optional)"}`;
        const error = errors[name] ? <p className="text-sm text-danger">{errors[name]}</p> : null;
        if (q.kind === "text")
          return (
            <label key={q.id} className="block space-y-1">
              <span className="text-sm font-medium">{label}</span>
              <input
                name={name}
                required={q.required}
                maxLength={REVIEW_ANSWER_TEXT_MAX}
                className={input}
              />
              {error}
            </label>
          );
        const options =
          q.kind === "choice" ? q.options : Array.from({ length: 11 }, (_, i) => String(i));
        return (
          <fieldset key={q.id} className="space-y-1">
            <legend className="mb-1 text-sm font-medium">{label}</legend>
            {q.kind === "scale" ? (
              <p className="text-xs text-muted">0 = gar nicht, 10 = auf jeden Fall</p>
            ) : null}
            <div className="flex flex-wrap gap-2">
              {options.map((o) => {
                const id = `${idPrefix}-${q.id}-${o}`;
                return (
                  <span key={o}>
                    <input
                      id={id}
                      type="radio"
                      name={name}
                      value={o}
                      required={q.required}
                      className="peer sr-only"
                    />
                    <label
                      htmlFor={id}
                      className="inline-flex min-h-11 min-w-11 cursor-pointer items-center justify-center rounded-full border border-border px-3 text-sm peer-checked:border-brand peer-checked:bg-brand peer-checked:text-brand-contrast peer-focus-visible:ring-2 peer-focus-visible:ring-brand"
                    >
                      {o}
                    </label>
                  </span>
                );
              })}
            </div>
            {error}
          </fieldset>
        );
      })}
    </>
  );
}
