"use client";

import { useActionState, useState } from "react";
import { Alert, Button, Field, Input, Textarea } from "@wawisys/ui";
import { ConfirmButton } from "@/components/confirm-button";
import {
  convertToGroupAction,
  endGroupAction,
  saveGroupAction,
  type ListingState,
} from "./actions";
import type { CategoryOption } from "./listing-form";

const SELECT =
  "min-h-11 w-full rounded-control border border-border bg-surface px-3 text-base sm:text-sm";
const CHECK = "size-5 accent-brand";

export interface GroupVariant {
  id: string;
  label: string;
  sku: string;
  checked: boolean;
  price: string;
  shopPrice: string;
  /** Bestand, sobald es einen Entwurf gibt */
  onHand: number | null;
}

/**
 * Artikel mit mehreren Varianten als ein eBay-Angebot mit Auswahl: Kategorie und Merkmale für den
 * ganzen Artikel, Häkchen und Preis je Variante.
 */
export function GroupForm({
  productId,
  categories,
  categoryId,
  aspects,
  variants,
  active,
}: {
  productId: string;
  categories: CategoryOption[];
  categoryId: string;
  aspects: string;
  variants: GroupVariant[];
  active: boolean;
}) {
  const [state, action, pending] = useActionState<ListingState, FormData>(saveGroupAction, {});
  const [ended, endAction, ending] = useActionState<ListingState, FormData>(endGroupAction, {});
  const known = categories.some((c) => c.id === categoryId);
  const [choice, setChoice] = useState(categoryId && !known ? "eigene" : categoryId);
  const [own, setOwn] = useState(known ? "" : categoryId);
  const selectedId = choice === "eigene" ? own : choice;
  const selectedName = categories.find((c) => c.id === choice)?.path ?? "";
  const message = state.error || state.saved ? state : ended;
  return (
    <div className="space-y-3">
      {message.error ? <Alert tone="danger">{message.error}</Alert> : null}
      {message.saved ? <Alert tone="success">{message.saved}</Alert> : null}
      <form action={action} className="space-y-4">
        <input type="hidden" name="productId" value={productId} />
        <input type="hidden" name="categoryId" value={selectedId} />
        <input type="hidden" name="categoryName" value={selectedName} />
        <Field label="eBay-Kategorie" htmlFor="group-cat">
          <select
            id="group-cat"
            value={choice}
            onChange={(e) => setChoice(e.target.value)}
            className={SELECT}
          >
            <option value="">Bitte wählen</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.path}
              </option>
            ))}
            <option value="eigene">Andere Kategorie (Nummer eingeben)</option>
          </select>
        </Field>
        {choice === "eigene" ? (
          <Field
            label="Kategorie-Nummer"
            htmlFor="group-own"
            hint="Steht bei eBay in der Adresse der Kategorie"
          >
            <Input
              id="group-own"
              inputMode="numeric"
              value={own}
              onChange={(e) => setOwn(e.target.value)}
            />
          </Field>
        ) : null}
        <Field
          label="Artikelmerkmale"
          htmlFor="group-aspects"
          hint="Gelten für alle Varianten, eins je Zeile, z. B. „Marke: Rösterei Nord“. Optionen wie Größe oder Farbe ergänzt wawisys je Variante."
        >
          <Textarea id="group-aspects" name="aspects" rows={3} defaultValue={aspects} />
        </Field>
        <fieldset className="space-y-1">
          <legend className="text-sm font-medium">Varianten im Angebot</legend>
          <ul className="divide-y divide-border rounded-control border border-border">
            {variants.map((v) => (
              <li key={v.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-3 py-1">
                <label className="flex min-h-11 flex-1 items-center gap-3 text-sm">
                  <input
                    type="checkbox"
                    name="variantIds"
                    value={v.id}
                    defaultChecked={v.checked}
                    className={CHECK}
                  />
                  <span>
                    {v.label}{" "}
                    <span className="font-mono text-xs text-muted">
                      {v.sku}
                      {v.onHand === null ? "" : ` · ${v.onHand} Stück`}
                    </span>
                  </span>
                </label>
                <Input
                  name={`price:${v.id}`}
                  inputMode="decimal"
                  defaultValue={v.price}
                  placeholder={v.shopPrice}
                  aria-label={`Preis bei eBay für ${v.label}`}
                  className="w-28"
                />
              </li>
            ))}
          </ul>
          <p className="text-sm text-muted">
            Preis leer = Shop-Preis. Varianten ohne Bestand bleiben als „ausverkauft“ im Angebot.
          </p>
        </fieldset>
        <div className="flex flex-wrap gap-2">
          <Button type="submit" name="intent" value="publish" disabled={pending}>
            {pending
              ? "Wird übertragen …"
              : active
                ? "Bei eBay aktualisieren"
                : "Bei eBay einstellen"}
          </Button>
          <Button type="submit" name="intent" value="save" variant="secondary" disabled={pending}>
            Nur speichern
          </Button>
        </div>
      </form>
      {active ? (
        <form action={endAction}>
          <input type="hidden" name="productId" value={productId} />
          <Button type="submit" variant="ghost" disabled={ending}>
            {ending ? "Wird beendet …" : "Angebot bei eBay beenden"}
          </Button>
        </form>
      ) : null}
    </div>
  );
}

/** Laufende Einzelangebote beenden und den Artikel als Variantengruppe neu einstellen */
export function ConvertForm({ productId }: { productId: string }) {
  const [state, action, pending] = useActionState<ListingState, FormData>(convertToGroupAction, {});
  return (
    <form action={action} className="space-y-3">
      {state.error ? <Alert tone="danger">{state.error}</Alert> : null}
      {state.saved ? <Alert tone="success">{state.saved}</Alert> : null}
      <input type="hidden" name="productId" value={productId} />
      <ConfirmButton
        variant="secondary"
        disabled={pending}
        question="Die Einzelangebote werden bei eBay beendet und als ein Angebot mit Auswahl neu eingestellt. Beobachter und Verkaufszahlen der alten Angebote gehen dabei verloren. Fortfahren?"
      >
        {pending ? "Wird umgestellt …" : "Als Gruppe neu einstellen"}
      </ConfirmButton>
    </form>
  );
}
