"use client";

import { useActionState, useState } from "react";
import { Alert, Button, Field, Input, Textarea } from "@wawisys/ui";
import type { Provider } from "@/lib/importers";
import { connectSourceAction, saveImportSettingsAction, type UmzugState } from "../actions";

function ShopifyFields({ v }: { v: Record<string, string> }) {
  const [kind, setKind] = useState(v.kind ?? "client");
  return (
    <>
      <Field label="Shopify-Adresse" htmlFor="shop" hint="z. B. dein-shop.myshopify.com">
        <Input
          id="shop"
          name="shop"
          defaultValue={v.shop ?? ""}
          required
          autoComplete="off"
          className="font-mono"
        />
      </Field>
      <fieldset className="space-y-2">
        <legend className="text-sm font-medium">Zugang</legend>
        {[
          ["client", "Client-ID und Secret (App aus dem Dev Dashboard)"],
          ["token", "Admin-API-Token einer bestehenden, älteren App (shpat_…)"],
        ].map(([value, label]) => (
          <label key={value} className="flex min-h-11 items-center gap-3 text-sm">
            <input
              type="radio"
              name="kind"
              value={value}
              checked={kind === value}
              onChange={() => setKind(value!)}
              className="size-5 accent-brand"
            />
            {label}
          </label>
        ))}
      </fieldset>
      {kind === "client" ? (
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Client-ID" htmlFor="clientId">
            <Input
              id="clientId"
              name="clientId"
              defaultValue={v.clientId ?? ""}
              autoComplete="off"
              className="font-mono"
            />
          </Field>
          <Field label="Client-Secret" htmlFor="clientSecret">
            <Input
              id="clientSecret"
              name="clientSecret"
              type="password"
              autoComplete="off"
              className="font-mono"
            />
          </Field>
        </div>
      ) : (
        <Field label="Admin-API-Token" htmlFor="accessToken">
          <Input
            id="accessToken"
            name="accessToken"
            type="password"
            autoComplete="off"
            className="font-mono"
          />
        </Field>
      )}
    </>
  );
}

function WooFields({ v }: { v: Record<string, string> }) {
  return (
    <>
      <Field label="Adresse des Shops" htmlFor="shop" hint="z. B. https://www.dein-shop.de">
        <Input
          id="shop"
          name="shop"
          defaultValue={v.shop ?? ""}
          required
          autoComplete="off"
          className="font-mono"
        />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Consumer Key" htmlFor="consumerKey">
          <Input
            id="consumerKey"
            name="consumerKey"
            defaultValue={v.consumerKey ?? ""}
            placeholder="ck_…"
            autoComplete="off"
            className="font-mono"
          />
        </Field>
        <Field label="Consumer Secret" htmlFor="consumerSecret">
          <Input
            id="consumerSecret"
            name="consumerSecret"
            type="password"
            placeholder="cs_…"
            autoComplete="off"
            className="font-mono"
          />
        </Field>
      </div>
    </>
  );
}

function ShopwareFields({ v }: { v: Record<string, string> }) {
  return (
    <>
      <Field label="Adresse des Shops" htmlFor="shop" hint="z. B. https://www.dein-shop.de">
        <Input
          id="shop"
          name="shop"
          defaultValue={v.shop ?? ""}
          required
          autoComplete="off"
          className="font-mono"
        />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Zugangs-ID" htmlFor="clientId">
          <Input
            id="clientId"
            name="clientId"
            defaultValue={v.clientId ?? ""}
            placeholder="SWIA…"
            autoComplete="off"
            className="font-mono"
          />
        </Field>
        <Field label="Sicherheitsschlüssel" htmlFor="clientSecret">
          <Input
            id="clientSecret"
            name="clientSecret"
            type="password"
            autoComplete="off"
            className="font-mono"
          />
        </Field>
      </div>
    </>
  );
}

function PlentyFields({ v }: { v: Record<string, string> }) {
  return (
    <>
      <Field
        label="Adresse des plentyONE-Systems"
        htmlFor="shop"
        hint="z. B. https://p12345.my.plentysystems.com oder deine Shop-Domain"
      >
        <Input
          id="shop"
          name="shop"
          defaultValue={v.shop ?? ""}
          required
          autoComplete="off"
          className="font-mono"
        />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Benutzername" htmlFor="username">
          <Input id="username" name="username" defaultValue={v.username ?? ""} autoComplete="off" />
        </Field>
        <Field label="Passwort" htmlFor="password">
          <Input id="password" name="password" type="password" autoComplete="off" />
        </Field>
      </div>
    </>
  );
}

function BillbeeFields({ v }: { v: Record<string, string> }) {
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <Field label="Billbee-Benutzername (E-Mail)" htmlFor="username">
        <Input id="username" name="username" defaultValue={v.username ?? ""} autoComplete="off" />
      </Field>
      <Field label="API-Passwort" htmlFor="password">
        <Input id="password" name="password" type="password" autoComplete="off" />
      </Field>
    </div>
  );
}

function WeclappFields({ v }: { v: Record<string, string> }) {
  return (
    <>
      <Field label="weclapp-Adresse" htmlFor="shop" hint="z. B. firma.weclapp.com">
        <Input
          id="shop"
          name="shop"
          defaultValue={v.shop ?? ""}
          required
          autoComplete="off"
          className="font-mono"
        />
      </Field>
      <Field label="API-Token" htmlFor="token">
        <Input id="token" name="token" type="password" autoComplete="off" className="font-mono" />
      </Field>
    </>
  );
}

export function ConnectForm({ provider }: { provider: Provider }) {
  const [state, action, pending] = useActionState<UmzugState, FormData>(connectSourceAction, {});
  const v = state.values ?? {};
  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="provider" value={provider} />
      {state.error ? <Alert tone="danger">{state.error}</Alert> : null}
      {provider === "shopify" ? (
        <ShopifyFields v={v} />
      ) : provider === "shopware" ? (
        <ShopwareFields v={v} />
      ) : provider === "billbee" ? (
        <BillbeeFields v={v} />
      ) : provider === "plenty" ? (
        <PlentyFields v={v} />
      ) : provider === "weclapp" ? (
        <WeclappFields v={v} />
      ) : (
        <WooFields v={v} />
      )}
      <Button type="submit" disabled={pending} className="w-full sm:w-auto">
        {pending ? "Wird geprüft …" : "Verbinden"}
      </Button>
    </form>
  );
}

export function SettingsForm({
  provider,
  defaultTaxRate,
  taxByType,
  importCustomers,
}: {
  provider: Provider;
  defaultTaxRate: number;
  taxByType: Record<string, number>;
  importCustomers: boolean;
}) {
  const [state, action, pending] = useActionState<UmzugState, FormData>(
    saveImportSettingsAction,
    {},
  );
  const woo = provider === "woocommerce";
  const shopware = provider === "shopware";
  const weclapp = provider === "weclapp";
  const plenty = provider === "plenty";
  const billbee = provider === "billbee";
  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="provider" value={provider} />
      {state.error ? <Alert tone="danger">{state.error}</Alert> : null}
      {state.message ? <Alert tone="success">{state.message}</Alert> : null}
      <Field
        label="Standard-Steuersatz"
        htmlFor="defaultTaxRate"
        hint={
          billbee
            ? "Billbee liefert den Steuersatz (voll/ermäßigt) je Artikel mit; dieser Satz gilt nur, wenn er fehlt."
            : plenty
              ? "plentyONE liefert den Steuersatz je Variation mit; dieser Satz gilt nur, wenn er fehlt."
              : weclapp
                ? "weclapp liefert die Steuerart je Artikel mit; dieser Satz gilt nur, wenn sie fehlt."
                : shopware
                  ? "Shopware liefert den Steuersatz je Artikel mit; dieser Satz gilt nur, wenn einer fehlt."
                  : woo
                    ? "Gilt für Artikel ohne passende Steuerklasse; die Steuerklassen stehen darunter."
                    : "Shopify kennt keine Steuersätze je Artikel; Ausnahmen je Produkttyp darunter."
        }
      >
        <select
          id="defaultTaxRate"
          name="defaultTaxRate"
          defaultValue={String(defaultTaxRate)}
          className="min-h-11 w-full rounded-control border border-border bg-surface px-3 text-base sm:w-48 sm:text-sm"
        >
          <option value="19">19 %</option>
          <option value="7">7 % (ermäßigt)</option>
          <option value="0">0 %</option>
        </select>
      </Field>
      {weclapp || plenty || billbee ? (
        <input type="hidden" name="taxByType" value="" />
      ) : (
        <Field
          label={woo ? "Steuerklassen" : "Ausnahmen je Produkttyp"}
          htmlFor="taxByType"
          hint={
            woo
              ? "Aus WooCommerce übernommen, z. B. „reduced-rate = 7“; anpassbar."
              : "Eine Zeile je Typ, z. B. „Bücher = 7“."
          }
        >
          <Textarea
            id="taxByType"
            name="taxByType"
            rows={3}
            defaultValue={Object.entries(taxByType)
              .map(([type, rate]) => `${type} = ${rate}`)
              .join("\n")}
            className="font-mono"
          />
        </Field>
      )}
      <label className="flex min-h-11 items-center gap-3 text-sm">
        <input
          type="checkbox"
          name="importCustomers"
          defaultChecked={importCustomers}
          className="size-5 accent-brand"
        />
        Kunden übernehmen (vorhandene mit gleicher E-Mail bleiben unverändert)
      </label>
      <Button type="submit" variant="secondary" disabled={pending}>
        Einstellungen speichern
      </Button>
    </form>
  );
}
