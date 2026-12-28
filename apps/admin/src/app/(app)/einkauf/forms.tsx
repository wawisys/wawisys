"use client";

import { useActionState, useState, useTransition, type ReactNode } from "react";
import { Alert, Button, Field, Input, Textarea } from "@wawisys/ui";
import type { FormState } from "../../(auth)/actions";
import { saveSupplierAction, saveSupplierItemAction, setTargetStockAction } from "./actions";
import { selectClass } from "./ui";

type Action = (prev: FormState, form: FormData) => Promise<FormState>;

/**
 * Formular mit Server-Action: zeigt Fehler und Erfolgsmeldung oberhalb der Felder. `confirm`
 * fragt vor dem Absenden nach (Löschen, Stornieren).
 */
export function StateForm({
  action,
  children,
  className,
  confirm,
}: {
  action: Action;
  children: ReactNode;
  className?: string;
  confirm?: string;
}) {
  const [state, formAction, pending] = useActionState<FormState, FormData>(action, {});
  return (
    <form
      action={formAction}
      className={className}
      onSubmit={
        confirm
          ? (e) => {
              if (!window.confirm(confirm)) e.preventDefault();
            }
          : undefined
      }
    >
      {state.error ? (
        <Alert tone="danger" className="mb-3">
          {state.error}
          {state.fieldErrors ? (
            <ul className="mt-1 list-disc pl-5">
              {Object.values(state.fieldErrors).map((message) => (
                <li key={message}>{message}</li>
              ))}
            </ul>
          ) : null}
        </Alert>
      ) : null}
      {state.notice ? (
        <Alert tone="success" className="mb-3">
          {state.notice}
        </Alert>
      ) : null}
      <fieldset disabled={pending} className="contents">
        {children}
      </fieldset>
    </form>
  );
}

export interface SupplierFormValues {
  id: string;
  name: string;
  contactName: string;
  email: string | null;
  phone: string;
  customerNumber: string;
  street: string;
  postalCode: string;
  city: string;
  country: string;
  leadTimeDays: number | null;
  notes: string;
  active: boolean;
}

/** Lieferant anlegen oder bearbeiten */
export function SupplierForm({ supplier }: { supplier?: SupplierFormValues }) {
  const [state, action, pending] = useActionState<FormState, FormData>(saveSupplierAction, {});
  const errors = state.fieldErrors ?? {};
  const text = (name: keyof SupplierFormValues, fallback: string) =>
    state.values?.[name] ?? fallback;
  return (
    <form action={action} className="space-y-4">
      {supplier ? <input type="hidden" name="id" value={supplier.id} /> : null}
      {state.error ? <Alert tone="danger">{state.error}</Alert> : null}
      {state.notice ? <Alert tone="success">{state.notice}</Alert> : null}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Name" htmlFor="name" error={errors.name}>
          <Input id="name" name="name" defaultValue={text("name", supplier?.name ?? "")} required />
        </Field>
        <Field label="Ansprechpartner" htmlFor="contactName" error={errors.contactName}>
          <Input
            id="contactName"
            name="contactName"
            defaultValue={text("contactName", supplier?.contactName ?? "")}
          />
        </Field>
        <Field
          label="E-Mail für Bestellungen"
          htmlFor="email"
          error={errors.email}
          hint="An diese Adresse schickt wawisys die Bestellung mit PDF."
        >
          <Input
            id="email"
            name="email"
            type="email"
            defaultValue={text("email", supplier?.email ?? "")}
          />
        </Field>
        <Field label="Telefon" htmlFor="phone" error={errors.phone}>
          <Input
            id="phone"
            name="phone"
            type="tel"
            defaultValue={text("phone", supplier?.phone ?? "")}
          />
        </Field>
        <Field
          label="Deine Kundennummer dort"
          htmlFor="customerNumber"
          error={errors.customerNumber}
        >
          <Input
            id="customerNumber"
            name="customerNumber"
            defaultValue={text("customerNumber", supplier?.customerNumber ?? "")}
          />
        </Field>
        <Field
          label="Lieferzeit in Tagen"
          htmlFor="leadTimeDays"
          error={errors.leadTimeDays}
          hint="Ergibt das erwartete Lieferdatum beim Bestellen."
        >
          <Input
            id="leadTimeDays"
            name="leadTimeDays"
            inputMode="numeric"
            className="font-mono"
            defaultValue={text("leadTimeDays", supplier?.leadTimeDays?.toString() ?? "")}
          />
        </Field>
      </div>
      <fieldset className="space-y-3">
        <legend className="text-sm font-medium">Anschrift (für das Bestell-PDF, freiwillig)</legend>
        <Field label="Straße und Hausnummer" htmlFor="street" error={errors.street}>
          <Input
            id="street"
            name="street"
            autoComplete="off"
            defaultValue={text("street", supplier?.street ?? "")}
          />
        </Field>
        <div className="grid gap-4 sm:grid-cols-[8rem_1fr_8rem]">
          <Field label="PLZ" htmlFor="postalCode" error={errors.postalCode}>
            <Input
              id="postalCode"
              name="postalCode"
              inputMode="numeric"
              autoComplete="off"
              defaultValue={text("postalCode", supplier?.postalCode ?? "")}
            />
          </Field>
          <Field label="Ort" htmlFor="city" error={errors.city}>
            <Input
              id="city"
              name="city"
              autoComplete="off"
              defaultValue={text("city", supplier?.city ?? "")}
            />
          </Field>
          <Field label="Land" htmlFor="country" error={errors.country} hint="z. B. DE, AT, CN">
            <Input
              id="country"
              name="country"
              maxLength={2}
              autoComplete="off"
              className="font-mono uppercase"
              defaultValue={text("country", supplier?.country ?? "DE")}
            />
          </Field>
        </div>
      </fieldset>
      <Field label="Notizen" htmlFor="notes" error={errors.notes}>
        <Textarea
          id="notes"
          name="notes"
          rows={3}
          defaultValue={text("notes", supplier?.notes ?? "")}
        />
      </Field>
      <label className="flex min-h-11 items-center gap-2 text-sm">
        <input
          type="checkbox"
          name="active"
          defaultChecked={state.values ? state.values.active === "on" : (supplier?.active ?? true)}
          className="size-5 accent-brand"
        />
        Aktiv (inaktive Lieferanten tauchen im Bestellvorschlag nicht auf)
      </label>
      <Button type="submit" disabled={pending}>
        {supplier ? "Speichern" : "Lieferant anlegen"}
      </Button>
    </form>
  );
}

export interface ItemFormValues {
  supplierSku: string;
  /** schon formatiert, z. B. „4,50“ */
  purchasePrice: string;
  minQuantity: number;
  /** Haltbarkeit bei Lieferung in Tagen; leer = aus den letzten Wareneingängen */
  shelfLifeDays: number | null;
  preferred: boolean;
}

/**
 * Einkaufsdaten eines Artikels bei einem Lieferanten. Fest ist entweder der Lieferant (Seite des
 * Lieferanten, Auswahl des Artikels) oder der Artikel (Lagerseite, Auswahl des Lieferanten); beim
 * Bearbeiten sind beide fest.
 */
export function ItemForm({
  supplierId,
  variantId,
  suppliers,
  variants,
  item,
  idPrefix,
}: {
  supplierId?: string;
  variantId?: string;
  suppliers?: { id: string; name: string }[];
  variants?: { variantId: string; title: string; sku: string }[];
  item?: ItemFormValues;
  idPrefix: string;
}) {
  const [state, action, pending] = useActionState<FormState, FormData>(saveSupplierItemAction, {});
  const errors = state.fieldErrors ?? {};
  const id = (name: string) => `${idPrefix}-${name}`;
  return (
    <form action={action} className="space-y-3">
      {state.error ? <Alert tone="danger">{state.error}</Alert> : null}
      {state.notice ? <Alert tone="success">{state.notice}</Alert> : null}
      {supplierId ? <input type="hidden" name="supplierId" value={supplierId} /> : null}
      {variantId ? <input type="hidden" name="variantId" value={variantId} /> : null}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {suppliers ? (
          <Field label="Lieferant" htmlFor={id("supplier")} error={errors.supplierId}>
            <select id={id("supplier")} name="supplierId" className={selectClass} required>
              <option value="">Bitte wählen</option>
              {suppliers.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </Field>
        ) : null}
        {variants ? (
          <Field
            label="Artikel"
            htmlFor={id("variant")}
            error={errors.variantId}
            className="sm:col-span-2 lg:col-span-4"
          >
            <select id={id("variant")} name="variantId" className={selectClass} required>
              <option value="">Bitte wählen</option>
              {variants.map((v) => (
                <option key={v.variantId} value={v.variantId}>
                  {v.title} · {v.sku}
                </option>
              ))}
            </select>
          </Field>
        ) : null}
        <Field label="Artikelnr. beim Lieferanten" htmlFor={id("sku")} error={errors.supplierSku}>
          <Input
            id={id("sku")}
            name="supplierSku"
            className="font-mono"
            defaultValue={item?.supplierSku ?? ""}
          />
        </Field>
        <Field label="EK netto (€)" htmlFor={id("price")} error={errors.purchasePrice}>
          <Input
            id={id("price")}
            name="purchasePrice"
            inputMode="decimal"
            className="font-mono"
            placeholder="4,50"
            defaultValue={item?.purchasePrice ?? ""}
          />
        </Field>
        <Field label="Mindestmenge" htmlFor={id("min")} error={errors.minQuantity}>
          <Input
            id={id("min")}
            name="minQuantity"
            inputMode="numeric"
            className="font-mono"
            defaultValue={item?.minQuantity ?? 1}
          />
        </Field>
        <Field
          label="Haltbarkeit bei Lieferung (Tage)"
          htmlFor={id("shelf")}
          error={errors.shelfLifeDays}
          hint="Nur Ware mit Charge. Leer = aus den letzten Wareneingängen."
        >
          <Input
            id={id("shelf")}
            name="shelfLifeDays"
            inputMode="numeric"
            className="font-mono"
            defaultValue={item?.shelfLifeDays ?? ""}
          />
        </Field>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <label className="flex min-h-11 items-center gap-2 text-sm">
          <input
            type="checkbox"
            name="preferred"
            defaultChecked={item?.preferred ?? false}
            className="size-5 accent-brand"
          />
          Hauptlieferant für diesen Artikel
        </label>
        <Button type="submit" variant={item ? "secondary" : "primary"} disabled={pending}>
          {item ? "Speichern" : "Zuordnen"}
        </Button>
      </div>
    </form>
  );
}

/** Zielbestand, gespeichert beim Verlassen des Feldes. Leer = doppelter Mindestbestand. */
export function TargetStockInput({
  variantId,
  value,
}: {
  variantId: string;
  value: number | null;
}) {
  const [saved, setSaved] = useState<"idle" | "ok" | "error">("idle");
  const [, startTransition] = useTransition();
  return (
    <Field
      label="Auffüllen bis"
      htmlFor={`target-${variantId}`}
      hint={
        saved === "ok"
          ? "Gespeichert."
          : saved === "error"
            ? undefined
            : "Zielbestand für den Bestellvorschlag; leer = doppelter Mindestbestand"
      }
      error={saved === "error" ? "Nur ganze Zahlen ab 0." : undefined}
      className="sm:w-64"
    >
      <Input
        id={`target-${variantId}`}
        inputMode="numeric"
        defaultValue={value ?? ""}
        className="font-mono"
        onBlur={(e) => {
          const next = e.target.value.trim();
          if (next === String(value ?? "")) return;
          startTransition(async () =>
            setSaved((await setTargetStockAction(variantId, next)) ? "ok" : "error"),
          );
        }}
      />
    </Field>
  );
}
