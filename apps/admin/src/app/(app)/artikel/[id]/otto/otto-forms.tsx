"use client";

import { useActionState } from "react";
import type { OttoAttribute, ProductSafetyContact } from "@wawisys/db";
import { Alert, Button, Field, Input } from "@wawisys/ui";
import { saveOttoAction, toggleOttoAction, type OttoState } from "./actions";

const SELECT =
  "min-h-11 w-full rounded-control border border-border bg-surface px-3 text-base sm:text-sm";

/** Auswahllisten nur bis zu dieser Länge – längere als Freitext mit Vorschlägen */
const MAX_OPTIONS = 150;

function AttributeField({ attribute, values }: { attribute: OttoAttribute; values: string[] }) {
  const id = `attr-${attribute.name.replace(/[^A-Za-z0-9]/g, "-")}`;
  const label = attribute.unit ? `${attribute.name} (${attribute.unit})` : attribute.name;
  const hint = [
    attribute.description,
    attribute.recommendedValues.length > 0
      ? `Vorschläge: ${attribute.recommendedValues.slice(0, 8).join(", ")}`
      : "",
    attribute.multiValue && attribute.allowedValues.length === 0 ? "Mehrere mit Komma trennen" : "",
  ]
    .filter(Boolean)
    .join(" · ")
    .slice(0, 300);
  if (attribute.allowedValues.length > 0 && attribute.allowedValues.length <= MAX_OPTIONS)
    return (
      <Field label={label} htmlFor={id} {...(hint ? { hint } : {})}>
        <select
          id={id}
          name={`attr:${attribute.name}`}
          multiple={attribute.multiValue}
          defaultValue={attribute.multiValue ? values : (values[0] ?? "")}
          className={attribute.multiValue ? `${SELECT} min-h-28 py-2` : SELECT}
        >
          {attribute.multiValue ? null : <option value="">–</option>}
          {attribute.allowedValues.map((v) => (
            <option key={v} value={v}>
              {v}
            </option>
          ))}
        </select>
      </Field>
    );
  return (
    <Field label={label} htmlFor={id} {...(hint ? { hint } : {})}>
      <Input
        id={id}
        name={`${attribute.multiValue ? "attrm" : "attr"}:${attribute.name}`}
        defaultValue={values.join(", ")}
        maxLength={500}
      />
    </Field>
  );
}

export interface OttoVariantRow {
  id: string;
  label: string;
  price: string;
  shopPrice: string;
}

/**
 * Ein Formular für den ganzen Artikel: Kategorie und Marke (vorher gesucht), Merkmale der
 * Kategorie, abweichender Hersteller, Preis je Variante. Speichern oder gleich einstellen.
 */
export function OttoForm({
  productId,
  category,
  brandId,
  brandName,
  attributes,
  values,
  maker,
  variants,
  published,
}: {
  productId: string;
  category: string;
  brandId: string;
  brandName: string;
  attributes: OttoAttribute[];
  values: Record<string, string[]>;
  maker: ProductSafetyContact | null;
  variants: OttoVariantRow[];
  published: boolean;
}) {
  const [state, action, pending] = useActionState<OttoState, FormData>(saveOttoAction, {});
  const important = attributes.filter((a) => /HIGH|MANDATORY/i.test(a.relevance));
  const more = attributes.filter((a) => !important.includes(a));
  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="productId" value={productId} />
      <input type="hidden" name="category" value={category} />
      <input type="hidden" name="brandId" value={brandId} />
      <input type="hidden" name="brandName" value={brandName} />
      {state.error ? <Alert tone="danger">{state.error}</Alert> : null}
      {state.saved ? <Alert tone="success">{state.saved}</Alert> : null}

      {important.length > 0 ? (
        <div className="grid gap-3 sm:grid-cols-2">
          {important.map((a) => (
            <AttributeField key={a.name} attribute={a} values={values[a.name] ?? []} />
          ))}
        </div>
      ) : null}
      {more.length > 0 ? (
        <details>
          <summary className="flex min-h-11 cursor-pointer items-center font-medium">
            Weitere Merkmale ({more.length})
          </summary>
          <div className="grid gap-3 pt-3 sm:grid-cols-2">
            {more.map((a) => (
              <AttributeField key={a.name} attribute={a} values={values[a.name] ?? []} />
            ))}
          </div>
        </details>
      ) : null}

      <details open={Boolean(maker)}>
        <summary className="flex min-h-11 cursor-pointer items-center font-medium">
          Anderer Hersteller (Produktsicherheit)
        </summary>
        <div className="space-y-3 pt-3">
          <p className="text-sm text-muted">
            Nur ausfüllen, wenn jemand anderes den Artikel herstellt. Sonst nennt OTTO deine Firma
            aus den Einstellungen.
          </p>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Hersteller" htmlFor="maker-name">
              <Input
                id="maker-name"
                name="makerName"
                defaultValue={maker?.name ?? ""}
                maxLength={100}
              />
            </Field>
            <Field label="Land (Kürzel)" htmlFor="maker-region">
              <Input
                id="maker-region"
                name="makerRegion"
                defaultValue={maker?.regionCode ?? ""}
                maxLength={2}
                autoCapitalize="characters"
              />
            </Field>
          </div>
          <Field label="Anschrift" htmlFor="maker-address" hint="Straße, PLZ, Ort, Land">
            <Input
              id="maker-address"
              name="makerAddress"
              defaultValue={maker?.address ?? ""}
              maxLength={300}
            />
          </Field>
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="E-Mail" htmlFor="maker-email">
              <Input
                id="maker-email"
                name="makerEmail"
                type="email"
                defaultValue={maker?.email ?? ""}
                maxLength={100}
              />
            </Field>
            <Field label="Website" htmlFor="maker-url">
              <Input
                id="maker-url"
                name="makerUrl"
                type="url"
                defaultValue={maker?.url ?? ""}
                maxLength={300}
              />
            </Field>
            <Field label="Telefon" htmlFor="maker-phone">
              <Input
                id="maker-phone"
                name="makerPhone"
                defaultValue={maker?.phone ?? ""}
                maxLength={20}
              />
            </Field>
          </div>
        </div>
      </details>

      <div className="space-y-3">
        <h3 className="font-medium">Preis bei OTTO</h3>
        <div className="grid gap-3 sm:grid-cols-2">
          {variants.map((v) => (
            <Field
              key={v.id}
              label={variants.length > 1 ? v.label : "Preis"}
              htmlFor={`price-${v.id}`}
              hint={`Leer = Shop-Preis (${v.shopPrice})`}
            >
              <Input
                id={`price-${v.id}`}
                name={`price:${v.id}`}
                inputMode="decimal"
                defaultValue={v.price}
              />
            </Field>
          ))}
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        <Button type="submit" name="intent" value="publish" disabled={pending}>
          {pending
            ? "Wird übertragen …"
            : published
              ? "Bei OTTO aktualisieren"
              : "Bei OTTO einstellen"}
        </Button>
        <Button type="submit" name="intent" value="save" variant="secondary" disabled={pending}>
          Nur speichern
        </Button>
      </div>
    </form>
  );
}

/** Variante bei OTTO abschalten bzw. wieder anbieten */
export function ToggleForm({
  productId,
  variantId,
  active,
}: {
  productId: string;
  variantId: string;
  active: boolean;
}) {
  const [state, action, pending] = useActionState<OttoState, FormData>(toggleOttoAction, {});
  return (
    <form action={action} className="space-y-2">
      <input type="hidden" name="productId" value={productId} />
      <input type="hidden" name="variantId" value={variantId} />
      <input type="hidden" name="active" value={active ? "0" : "1"} />
      {state.error ? <Alert tone="danger">{state.error}</Alert> : null}
      {state.saved ? <Alert tone="success">{state.saved}</Alert> : null}
      <Button type="submit" variant="ghost" disabled={pending}>
        {pending ? "Einen Moment …" : active ? "Bei OTTO abschalten" : "Wieder anbieten"}
      </Button>
    </form>
  );
}
