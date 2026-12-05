"use client";

import { useActionState } from "react";
import { Alert, Button } from "@wawisys/ui";
import type { FormState } from "../../../(auth)/actions";
import { deleteWarehouseAction, saveWarehouseAction } from "./actions";

const field =
  "block min-h-11 w-full rounded-control border border-border bg-surface px-3 text-base sm:text-sm";

export interface WarehouseValues {
  id: string;
  name: string;
  street: string;
  postalCode: string;
  city: string;
  country: string;
  sellable: boolean;
}

/** Lager anlegen (ohne `warehouse`) oder ändern */
export function WarehouseForm({ warehouse }: { warehouse: WarehouseValues | null }) {
  const [state, action, pending] = useActionState<FormState, FormData>(saveWarehouseAction, {});
  return (
    <form action={action} className="space-y-4">
      {state.error ? <Alert tone="danger">{state.error}</Alert> : null}
      {state.notice ? <Alert tone="success">{state.notice}</Alert> : null}
      <input type="hidden" name="id" value={warehouse?.id ?? ""} />
      <label className="block space-y-1">
        <span className="text-sm font-medium">Name</span>
        <input
          name="name"
          required
          maxLength={60}
          defaultValue={warehouse?.name ?? ""}
          placeholder="z. B. Außenlager"
          className={field}
        />
      </label>
      <div className="grid gap-4 sm:grid-cols-[1fr_8rem_1fr_5rem]">
        <label className="block space-y-1">
          <span className="text-sm font-medium">Straße (optional)</span>
          <input
            name="street"
            maxLength={120}
            defaultValue={warehouse?.street ?? ""}
            autoComplete="street-address"
            className={field}
          />
        </label>
        <label className="block space-y-1">
          <span className="text-sm font-medium">PLZ</span>
          <input
            name="postalCode"
            maxLength={12}
            defaultValue={warehouse?.postalCode ?? ""}
            inputMode="numeric"
            className={field}
          />
        </label>
        <label className="block space-y-1">
          <span className="text-sm font-medium">Ort</span>
          <input
            name="city"
            maxLength={80}
            defaultValue={warehouse?.city ?? ""}
            className={field}
          />
        </label>
        <label className="block space-y-1">
          <span className="text-sm font-medium">Land</span>
          <input
            name="country"
            maxLength={2}
            defaultValue={warehouse?.country ?? "DE"}
            className={`${field} uppercase`}
          />
        </label>
      </div>
      <label className="flex items-start gap-3 text-sm">
        <input
          type="checkbox"
          name="sellable"
          defaultChecked={warehouse?.sellable ?? true}
          className="mt-0.5 size-5 shrink-0 accent-brand"
        />
        <span>
          <span className="font-medium">Für den Shop</span>
          <span className="block text-muted">
            Der Bestand zählt im Shop als verfügbar, Verkäufe buchen von hier ab. Aus z. B. für
            Messeware, Retouren oder Reserve.
          </span>
        </span>
      </label>
      <Button type="submit" disabled={pending}>
        {pending ? "Speichert …" : warehouse ? "Speichern" : "Lager anlegen"}
      </Button>
    </form>
  );
}

/** Löschen mit Rückfrage; die Fehlermeldung (z. B. „schon gebucht“) erscheint am Knopf */
export function DeleteWarehouse({ id, name }: { id: string; name: string }) {
  const [state, action, pending] = useActionState<FormState, FormData>(deleteWarehouseAction, {});
  return (
    <form
      action={action}
      className="space-y-2"
      onSubmit={(e) => {
        if (!window.confirm(`Lager „${name}“ löschen?`)) e.preventDefault();
      }}
    >
      <input type="hidden" name="id" value={id} />
      {state.error ? <Alert tone="danger">{state.error}</Alert> : null}
      <Button type="submit" variant="ghost" className="text-danger" disabled={pending}>
        Lager löschen
      </Button>
    </form>
  );
}
