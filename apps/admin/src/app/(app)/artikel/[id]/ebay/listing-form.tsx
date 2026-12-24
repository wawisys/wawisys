"use client";

import { useActionState, useState } from "react";
import { Alert, Button, Field, Input, Textarea } from "@wawisys/ui";
import { endListingAction, saveListingAction, type ListingState } from "./actions";

const SELECT =
  "min-h-11 w-full rounded-control border border-border bg-surface px-3 text-base sm:text-sm";

export interface CategoryOption {
  id: string;
  path: string;
}

/** Angebot einer Variante: Kategorie, Preis, Merkmale; speichern, einstellen, beenden */
export function ListingForm({
  productId,
  variantId,
  categories,
  categoryId,
  price,
  aspects,
  active,
  shopPrice,
}: {
  productId: string;
  variantId: string;
  categories: CategoryOption[];
  categoryId: string;
  price: string;
  aspects: string;
  active: boolean;
  shopPrice: string;
}) {
  const [state, action, pending] = useActionState<ListingState, FormData>(saveListingAction, {});
  const [ended, endAction, ending] = useActionState<ListingState, FormData>(endListingAction, {});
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
      <form action={action} className="space-y-3">
        <input type="hidden" name="productId" value={productId} />
        <input type="hidden" name="variantId" value={variantId} />
        <input type="hidden" name="categoryId" value={selectedId} />
        <input type="hidden" name="categoryName" value={selectedName} />
        <Field label="eBay-Kategorie" htmlFor={`cat-${variantId}`}>
          <select
            id={`cat-${variantId}`}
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
            htmlFor={`own-${variantId}`}
            hint="Steht bei eBay in der Adresse der Kategorie"
          >
            <Input
              id={`own-${variantId}`}
              inputMode="numeric"
              value={own}
              onChange={(e) => setOwn(e.target.value)}
            />
          </Field>
        ) : null}
        <Field
          label="Preis bei eBay"
          htmlFor={`price-${variantId}`}
          hint={`Leer = Shop-Preis (${shopPrice})`}
        >
          <Input id={`price-${variantId}`} name="price" inputMode="decimal" defaultValue={price} />
        </Field>
        <Field
          label="Artikelmerkmale"
          htmlFor={`aspects-${variantId}`}
          hint="Eins je Zeile, z. B. „Marke: Rösterei Nord“. eBay verlangt je Kategorie bestimmte Merkmale."
        >
          <Textarea id={`aspects-${variantId}`} name="aspects" rows={3} defaultValue={aspects} />
        </Field>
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
          <input type="hidden" name="variantId" value={variantId} />
          <Button type="submit" variant="ghost" disabled={ending}>
            {ending ? "Wird beendet …" : "Angebot bei eBay beenden"}
          </Button>
        </form>
      ) : null}
    </div>
  );
}
