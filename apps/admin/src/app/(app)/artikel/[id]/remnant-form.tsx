"use client";

import { useActionState } from "react";
import { Button, Field, Input } from "@wawisys/ui";
import { REMNANT_MAX_PERCENT } from "@wawisys/db/remnant";
import { saveRemnantAction } from "./remnant-actions";

/*
 * Restbestand für den KI Automat: Gibt es in einer Woche keine passende MHD-Charge, senkt der
 * Automat den Preis dauerhaft um den Rabatt (vom niedrigsten Preis der letzten 30 Tage) und
 * bewirbt den Artikel mit Banner und Mail – je nach Modus erst nach Freigabe.
 */
export function RemnantForm({
  productId,
  remnant,
  percent,
  reducedAt,
}: {
  productId: string;
  remnant: boolean;
  percent: number;
  /** Datum der Senkung, z. B. „02.01.2027“; null = noch nicht gesenkt */
  reducedAt: string | null;
}) {
  const [state, save, saving] = useActionState(saveRemnantAction, {});
  return (
    <form action={save} className="space-y-3" data-restbestand>
      <input type="hidden" name="productId" value={productId} />
      <label className="flex min-h-11 items-center gap-3 text-sm">
        <input
          type="checkbox"
          name="remnant"
          defaultChecked={remnant}
          className="size-5 accent-brand"
        />
        <span>Restbestand für KI Automat</span>
      </label>
      <Field
        label="Rabatt in %"
        htmlFor="remnant-percent"
        hint="Vorschlag 30 %. Gerechnet vom niedrigsten Preis der letzten 30 Tage – der Shop nennt ihn dazu."
      >
        <Input
          id="remnant-percent"
          name="remnantPercent"
          type="number"
          inputMode="numeric"
          min={1}
          max={REMNANT_MAX_PERCENT}
          defaultValue={percent}
          className="max-w-32"
        />
      </Field>
      <p className="text-sm text-muted">
        {reducedAt
          ? `Der KI Automat hat den Preis am ${reducedAt} gesenkt. Er senkt ihn je Artikel nur einmal.`
          : "Gibt es in einer Woche keine passende MHD-Charge, senkt der KI Automat den Preis aller Varianten dauerhaft und zeigt den Artikel eine Woche als Angebot auf der Startseite und in der Angebotsmail – je nach Modus erst nach deiner Freigabe."}
      </p>
      {state.error ? (
        <p role="alert" className="text-sm font-medium text-danger">
          {state.error}
        </p>
      ) : state.notice ? (
        <p role="status" className="text-sm text-success">
          {state.notice}
        </p>
      ) : null}
      <Button type="submit" variant="secondary" disabled={saving}>
        {saving ? "Speichert …" : "Speichern"}
      </Button>
    </form>
  );
}
