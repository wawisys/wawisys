"use client";

import { useState } from "react";
import { Copy } from "lucide-react";
import { Button, Field, Input } from "@wawisys/ui";

/*
 * Direktlink zur Kasse (Sprint S9, Schritt 3): Variante, optional Abo-Plan und Menge wählen, Link
 * kopieren – für Mails, Social Media oder QR-Codes. Der Shop legt den Artikel in den Korb und
 * öffnet die Kasse (Storefront /kaufen).
 */

const SELECT =
  "min-h-11 w-full rounded-control border border-border bg-surface px-3 py-2 text-base";

export function CheckoutLink({
  shop,
  variants,
  plans,
  subscriptionOnly,
}: {
  /** Adresse des Shops, z. B. https://demo.wawisys.com */
  shop: string;
  variants: { id: string; sku: string; label: string }[];
  /** Abo-Pläne; variantIds null = alle Varianten */
  plans: { id: string; name: string; variantIds: string[] | null }[];
  subscriptionOnly: boolean;
}) {
  const [variantId, setVariant] = useState(variants[0]?.id ?? "");
  const [planChoice, setPlan] = useState(subscriptionOnly ? (plans[0]?.id ?? "") : "");
  const [quantity, setQuantity] = useState(1);
  const [copied, setCopied] = useState(false);
  const variant = variants.find((v) => v.id === variantId) ?? variants[0];
  const usable = plans.filter((p) => !p.variantIds || p.variantIds.includes(variant?.id ?? ""));
  const plan = usable.some((p) => p.id === planChoice)
    ? planChoice
    : subscriptionOnly
      ? (usable[0]?.id ?? "")
      : "";
  if (!variant) return null;
  const query = new URLSearchParams({ sku: variant.sku });
  if (plan) query.set("abo", plan);
  if (quantity > 1) query.set("menge", String(quantity));
  const link = `${shop}/kaufen?${query.toString()}`;

  return (
    <div className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-3">
        {variants.length > 1 ? (
          <Field label="Variante" htmlFor="cl-variant">
            <select
              id="cl-variant"
              value={variant.id}
              onChange={(e) => setVariant(e.target.value)}
              className={SELECT}
            >
              {variants.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.label || v.sku}
                </option>
              ))}
            </select>
          </Field>
        ) : null}
        {usable.length > 0 ? (
          <Field label="Kauf" htmlFor="cl-plan">
            <select
              id="cl-plan"
              value={plan}
              onChange={(e) => setPlan(e.target.value)}
              className={SELECT}
            >
              {subscriptionOnly ? null : <option value="">Einmalkauf</option>}
              {usable.map((p) => (
                <option key={p.id} value={p.id}>
                  Im Abo: {p.name}
                </option>
              ))}
            </select>
          </Field>
        ) : null}
        <Field label="Menge" htmlFor="cl-qty">
          <Input
            id="cl-qty"
            type="number"
            inputMode="numeric"
            min={1}
            max={99}
            value={quantity}
            onChange={(e) => setQuantity(Math.min(99, Math.max(1, Number(e.target.value) || 1)))}
          />
        </Field>
      </div>
      <div className="flex flex-col gap-2 sm:flex-row">
        <Input readOnly value={link} aria-label="Direktlink" className="font-mono text-sm" />
        <Button
          type="button"
          variant="secondary"
          onClick={async () => {
            await navigator.clipboard.writeText(link);
            setCopied(true);
            setTimeout(() => setCopied(false), 2000);
          }}
        >
          <Copy aria-hidden className="size-4" />
          {copied ? "Kopiert" : "Kopieren"}
        </Button>
      </div>
      <p className="text-sm text-muted">
        Wer den Link öffnet, landet mit dem Artikel im Warenkorb direkt in der Kasse. Öffnet man ihn
        noch einmal, kommt der Artikel nicht doppelt in den Korb.
      </p>
    </div>
  );
}
