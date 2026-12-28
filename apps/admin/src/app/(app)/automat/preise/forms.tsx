"use client";

import { useActionState, type ReactNode } from "react";
import {
  PRICE_RULE_LABELS,
  PRICE_RULE_LIMITS,
  type PriceRuleValues,
} from "@wawisys/db/price-rules";
import { Alert, Button, Input } from "@wawisys/ui";
import {
  applyPricesAction,
  deletePriceRuleAction,
  savePriceRuleAction,
  undoPriceAction,
  type PriceState,
} from "./actions";

/* Formulare der Preisvorschläge (KI Automat Sprint 8) */

function Message({ state }: { state: PriceState }) {
  if (state.error) return <Alert tone="danger">{state.error}</Alert>;
  if (state.saved) return <Alert tone="success">{state.saved}</Alert>;
  return null;
}

/** Liste der Vorschläge: Haken je Zeile, „Übernehmen“ je Zeile oder „Ausgewählte übernehmen“ */
export function ApplyPricesForm({ children, count }: { children: ReactNode; count: number }) {
  const [state, action, pending] = useActionState(applyPricesAction, {});
  return (
    <form action={action} className="space-y-3">
      <Message state={state} />
      {children}
      {count > 1 ? (
        <Button type="submit" disabled={pending}>
          {pending ? "Übernimmt …" : "Ausgewählte übernehmen"}
        </Button>
      ) : null}
    </form>
  );
}

/** Liste der übernommenen Preise; „Rückgängig“ je Zeile schickt ihre ID */
export function UndoPricesForm({ children }: { children: ReactNode }) {
  const [state, action] = useActionState(undoPriceAction, {});
  return (
    <form action={action} className="space-y-2">
      <Message state={state} />
      {children}
    </form>
  );
}

const KEYS = Object.keys(PRICE_RULE_LIMITS) as (keyof PriceRuleValues)[];

/** Standard (ohne Kategorie) oder Abweichung je Kategorie; neue Abweichung mit Auswahl */
export function PriceRuleForm({
  categoryId,
  values,
  categories,
  idPrefix,
}: {
  /** gesetzt = Abweichung dieser Kategorie; "" = Standard */
  categoryId?: string;
  values: PriceRuleValues;
  /** Auswahl für eine neue Abweichung */
  categories?: { id: string; name: string }[];
  idPrefix: string;
}) {
  const [state, action, pending] = useActionState(savePriceRuleAction, {});
  const [removed, remove, removing] = useActionState(deletePriceRuleAction, {});
  return (
    <div className="space-y-3">
      <form action={action} className="space-y-3">
        <Message state={state} />
        {categories ? (
          <label className="block text-sm">
            <span className="mb-1 block font-medium">Kategorie</span>
            <select
              name="categoryId"
              required
              className="min-h-11 w-full rounded-control border border-border bg-surface px-3 text-base sm:text-sm"
            >
              <option value="">Bitte wählen</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
        ) : (
          <input type="hidden" name="categoryId" value={categoryId ?? ""} />
        )}
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {KEYS.map((key) => (
            <label key={key} className="block text-sm" htmlFor={`${idPrefix}-${key}`}>
              <span className="mb-1 block font-medium">{PRICE_RULE_LABELS[key]}</span>
              <Input
                id={`${idPrefix}-${key}`}
                name={key}
                inputMode="numeric"
                className="font-mono"
                defaultValue={values[key]}
              />
            </label>
          ))}
        </div>
        <Button type="submit" variant={categories ? "primary" : "secondary"} disabled={pending}>
          {categories ? "Abweichung anlegen" : "Speichern"}
        </Button>
      </form>
      {categoryId ? (
        <form action={remove} className="space-y-2">
          <Message state={removed} />
          <input type="hidden" name="categoryId" value={categoryId} />
          <Button type="submit" variant="secondary" disabled={removing}>
            Abweichung entfernen
          </Button>
        </form>
      ) : null}
    </div>
  );
}
