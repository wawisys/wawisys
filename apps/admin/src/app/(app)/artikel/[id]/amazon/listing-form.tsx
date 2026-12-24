"use client";

import { useActionState } from "react";
import { Alert, Button, Field, Input } from "@wawisys/ui";
import { endListingAction, saveListingAction, type ListingState } from "./actions";

/** Angebot einer Variante: Amazon-Produkt (ASIN) und Preis; speichern, einstellen, löschen */
export function ListingForm({
  productId,
  variantId,
  asin,
  price,
  active,
  shopPrice,
}: {
  productId: string;
  variantId: string;
  asin: string;
  price: string;
  active: boolean;
  shopPrice: string;
}) {
  const [state, action, pending] = useActionState<ListingState, FormData>(saveListingAction, {});
  const [ended, endAction, ending] = useActionState<ListingState, FormData>(endListingAction, {});
  const message = state.error || state.saved ? state : ended;
  return (
    <div className="space-y-3">
      {message.error ? <Alert tone="danger">{message.error}</Alert> : null}
      {message.saved ? <Alert tone="success">{message.saved}</Alert> : null}
      <form action={action} className="space-y-3">
        <input type="hidden" name="productId" value={productId} />
        <input type="hidden" name="variantId" value={variantId} />
        <Field
          label="Amazon-Produkt (ASIN)"
          htmlFor={`asin-${variantId}`}
          hint="Steht auf der Produktseite bei Amazon unter „Produktinformation“"
        >
          <Input
            id={`asin-${variantId}`}
            name="asin"
            defaultValue={asin}
            autoCapitalize="characters"
            maxLength={10}
          />
        </Field>
        <Field
          label="Preis bei Amazon"
          htmlFor={`price-${variantId}`}
          hint={`Leer = Shop-Preis (${shopPrice})`}
        >
          <Input id={`price-${variantId}`} name="price" inputMode="decimal" defaultValue={price} />
        </Field>
        <div className="flex flex-wrap gap-2">
          <Button type="submit" name="intent" value="publish" disabled={pending}>
            {pending
              ? "Wird übertragen …"
              : active
                ? "Bei Amazon aktualisieren"
                : "Bei Amazon einstellen"}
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
            {ending ? "Wird gelöscht …" : "Angebot bei Amazon löschen"}
          </Button>
        </form>
      ) : null}
    </div>
  );
}
