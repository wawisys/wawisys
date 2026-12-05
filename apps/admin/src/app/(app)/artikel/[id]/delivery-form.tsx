"use client";

import { useActionState } from "react";
import { Button, Field } from "@wawisys/ui";
import { PRODUCT_DELIVERIES, type ProductDelivery } from "@wawisys/db/catalog";
import { saveDeliveryAction } from "./delivery-actions";

/*
 * Lieferart im Artikel (S8): „Ohne Versand“ für Mitgliedschaften – kein Lager, kein Porto. Dazu
 * „Nur für Mitglieder“: im Shop gesperrt für alle ohne laufende Mitgliedschaft.
 */

const SELECT =
  "min-h-11 w-full rounded-control border border-border bg-surface px-3 py-2 text-base";

export function DeliveryForm({
  productId,
  delivery,
  membersOnly,
  categoryMembersOnly,
}: {
  productId: string;
  delivery: ProductDelivery;
  membersOnly: boolean;
  /** Die Kategorie ist schon nur für Mitglieder */
  categoryMembersOnly: boolean;
}) {
  const [state, save, saving] = useActionState(saveDeliveryAction, {});
  return (
    <form action={save} className="space-y-3">
      <input type="hidden" name="productId" value={productId} />
      <Field label="Lieferart" htmlFor="product-delivery">
        <select id="product-delivery" name="delivery" defaultValue={delivery} className={SELECT}>
          {Object.entries(PRODUCT_DELIVERIES).map(([key, label]) => (
            <option key={key} value={key}>
              {label}
            </option>
          ))}
        </select>
      </Field>
      <p className="text-sm text-muted">
        „Ohne Versand“ ist für Mitgliedschaften gedacht: kein Bestand, kein Porto, die Bestellung
        ist mit der Zahlung erledigt und bekommt ihre Rechnung.
      </p>
      <label className="flex min-h-11 items-center gap-3 text-sm">
        <input
          type="checkbox"
          name="membersOnly"
          defaultChecked={membersOnly}
          className="size-5 accent-brand"
        />
        <span>Nur für Mitglieder</span>
      </label>
      <p className="text-sm text-muted">
        {categoryMembersOnly
          ? "Die Kategorie dieses Artikels ist schon nur für Mitglieder."
          : "Im Shop sehen und kaufen ihn nur Kunden mit laufender Mitgliedschaft; er steht nicht in der Sitemap."}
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
