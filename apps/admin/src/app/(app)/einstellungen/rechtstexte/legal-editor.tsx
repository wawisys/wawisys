"use client";

import { useActionState, useRef } from "react";
import { Alert, Button, Textarea } from "@wawisys/ui";
import { saveLegalAction, type LegalState } from "./actions";

export function LegalEditor({
  kind,
  initial,
  rows = 14,
  minLength,
  template,
  placeholder,
}: {
  kind: string;
  initial: string;
  rows?: number;
  minLength?: number;
  template?: { label: string; text: string };
  placeholder?: string;
}) {
  const [state, action, pending] = useActionState<LegalState, FormData>(saveLegalAction, {});
  const area = useRef<HTMLTextAreaElement>(null);
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="kind" value={kind} />
      {state.error ? <Alert tone="danger">{state.error}</Alert> : null}
      {state.saved ? <Alert tone="success">Gespeichert.</Alert> : null}
      <Textarea
        ref={area}
        name="content"
        rows={rows}
        defaultValue={state.values?.content ?? initial}
        placeholder={placeholder}
        aria-label="Text"
        className="font-mono text-sm"
      />
      <p className="text-xs text-muted">
        „# “ für Überschriften, „## “ für Zwischenüberschriften, „- “ für Listen, Leerzeile für
        einen neuen Absatz.
        {minLength ? ` Zählt ab ${minLength} Zeichen als befüllt.` : ""}
      </p>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={pending}>
          {pending ? "Wird gespeichert …" : "Speichern"}
        </Button>
        {template ? (
          <Button
            type="button"
            variant="secondary"
            onClick={() => {
              if (!area.current) return;
              if (area.current.value.trim() && !window.confirm("Den vorhandenen Text ersetzen?"))
                return;
              area.current.value = template.text;
            }}
          >
            {template.label}
          </Button>
        ) : null}
      </div>
    </form>
  );
}
