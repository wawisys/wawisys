"use client";

import { useActionState, useState, useTransition, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { cx } from "@/lib/cx";
import { WarrantyNotice } from "@/components/warranty-notice";
import { setCountryAction } from "../cart-actions";
import type { PaymentMethod } from "@/lib/payment";
import { placeOrderAction, type CheckoutState } from "./checkout-actions";

const INPUT =
  "min-h-11 w-full rounded-control border border-border bg-surface px-3 py-2 text-base aria-invalid:border-danger";

export function CheckoutForm({
  countries,
  country,
  methods,
  blocked,
  summary,
  base,
  subscription = false,
  giftable = false,
  memberEmail = null,
  memberNote = "",
  digital = false,
  warranty = false,
  reviewRequests = false,
  prefill,
}: {
  countries: { code: string; name: string }[];
  country: string;
  methods: PaymentMethod[];
  blocked: boolean;
  summary: ReactNode;
  base: string;
  /** Abo im Korb: Knopf „Zahlungspflichtig abonnieren“ (§ 312j Abs. 3 BGB) */
  subscription?: boolean;
  /** Nur Prepaid-Abos im Korb: „Als Geschenk verschicken“ (S7) */
  giftable?: boolean;
  /** Als Mitglied angemeldet (S8): Rabatt gilt nur mit dieser Adresse, daher fest */
  memberEmail?: string | null;
  /** Hinweis unter der festen Adresse (Mitglied oder Kauf auf Rechnung) */
  memberNote?: string;
  /** Artikel mit Downloads im Korb (S8): Zustimmung nach § 356 Abs. 5 BGB abfragen */
  digital?: boolean;
  /** Waren im Korb: EU-Mitteilung zur gesetzlichen Gewährleistung vor dem Bestellen */
  warranty?: boolean;
  /** Bewertungsanfragen an (R2): Häkchen für die Einwilligung zeigen */
  reviewRequests?: boolean;
  /** Angemeldet mit Kundenkonto (C11): gespeicherte Angaben als Startwerte */
  prefill?: Record<string, string>;
}) {
  const router = useRouter();
  const [state, action, submitting] = useActionState<CheckoutState, FormData>(placeOrderAction, {
    error: null,
  });
  const [refreshing, startTransition] = useTransition();
  const v = state.values ?? prefill ?? {};
  const [separateBilling, setSeparateBilling] = useState(Boolean(v.separateBilling));
  const [gift, setGift] = useState(Boolean(v.gift));
  const errors = state.fieldErrors ?? {};

  const field = (name: string, label: string, props: Record<string, unknown> = {}) => (
    <label className="block space-y-1 text-sm">
      <span>{label}</span>
      <input
        name={name}
        defaultValue={v[name] ?? ""}
        aria-invalid={errors[name] ? true : undefined}
        aria-describedby={errors[name] ? `${name}-error` : undefined}
        className={INPUT}
        {...props}
      />
      {errors[name] ? (
        <span id={`${name}-error`} className="block text-xs text-danger">
          {errors[name]}
        </span>
      ) : null}
    </label>
  );

  const address = (prefix: string, onCountry?: (code: string) => void) => (
    <div className="grid gap-3 sm:grid-cols-2">
      <div className="sm:col-span-2">
        {field(`${prefix}Name`, "Vor- und Nachname", {
          autoComplete: `${prefix === "ship" ? "shipping" : "billing"} name`,
          required: true,
        })}
      </div>
      <div className="sm:col-span-2">
        {field(`${prefix}Company`, "Firma (optional)", { autoComplete: "organization" })}
      </div>
      <div className="sm:col-span-2">
        {field(`${prefix}Street`, "Straße und Hausnummer", {
          autoComplete: "address-line1",
          required: true,
        })}
      </div>
      <div className="sm:col-span-2">
        {field(`${prefix}Street2`, "Adresszusatz (optional)", { autoComplete: "address-line2" })}
      </div>
      {field(`${prefix}PostalCode`, "PLZ", {
        autoComplete: "postal-code",
        inputMode: "numeric",
        required: true,
      })}
      {field(`${prefix}City`, "Ort", { autoComplete: "address-level2", required: true })}
      <label className="block space-y-1 text-sm sm:col-span-2">
        <span>Land</span>
        <select
          name={`${prefix}Country`}
          defaultValue={v[`${prefix}Country`] ?? country}
          autoComplete="country"
          className={INPUT}
          onChange={onCountry ? (e) => onCountry(e.target.value) : undefined}
        >
          {countries.map((c) => (
            <option key={c.code} value={c.code}>
              {c.name}
            </option>
          ))}
        </select>
      </label>
    </div>
  );

  // Versandkosten hängen am Lieferland: Korb umstellen und Übersicht neu laden
  const changeCountry = (code: string) =>
    startTransition(async () => {
      await setCountryAction(code);
      router.refresh();
    });

  return (
    <form action={action} className="space-y-8" noValidate>
      <fieldset className="space-y-3">
        <legend className="mb-2 font-display text-lg font-semibold">Kontakt</legend>
        {memberEmail ? (
          <div className="space-y-1">
            {field("email", "E-Mail", {
              type: "email",
              readOnly: true,
              value: memberEmail,
              defaultValue: undefined,
              "aria-describedby": "email-member",
            })}
            <p id="email-member" className="text-xs text-muted">
              {memberNote}
            </p>
          </div>
        ) : (
          field("email", "E-Mail", { type: "email", autoComplete: "email", required: true })
        )}
        {field("phone", "Telefon (optional, für Rückfragen zur Lieferung)", {
          type: "tel",
          autoComplete: "tel",
        })}
      </fieldset>

      {giftable ? (
        <label className="flex min-h-11 items-center gap-3 rounded-card border border-border p-4 text-sm has-checked:border-brand">
          <input
            type="checkbox"
            name="gift"
            value="1"
            checked={gift}
            onChange={(e) => setGift(e.target.checked)}
            className="size-5 accent-brand"
          />
          <span>
            <span className="block font-medium">Als Geschenk verschicken</span>
            <span className="block text-muted">
              Wir liefern an die beschenkte Person, ohne Preise. Das Abo endet nach den bezahlten
              Lieferungen.
            </span>
          </span>
        </label>
      ) : null}

      <fieldset className="space-y-3">
        <legend className="mb-2 font-display text-lg font-semibold">
          {gift ? "Lieferadresse der beschenkten Person" : "Lieferadresse"}
        </legend>
        {address("ship", changeCountry)}
        {gift ? (
          <>
            <input type="hidden" name="separateBilling" value="1" />
            {field("giftEmail", "E-Mail der beschenkten Person (optional, für eine Geschenkmail)", {
              type: "email",
            })}
            <label className="block space-y-1 text-sm">
              <span>Grußtext (optional, liegt der Sendung bei)</span>
              <textarea
                name="giftMessage"
                rows={3}
                defaultValue={v.giftMessage ?? ""}
                aria-invalid={errors.giftMessage ? true : undefined}
                className={INPUT}
                maxLength={500}
              />
              {errors.giftMessage ? (
                <span className="block text-xs text-danger">{errors.giftMessage}</span>
              ) : null}
            </label>
          </>
        ) : (
          <label className="flex min-h-11 items-center gap-3 text-sm">
            <input
              type="checkbox"
              name="separateBilling"
              value="1"
              checked={separateBilling}
              onChange={(e) => setSeparateBilling(e.target.checked)}
              className="size-5 accent-brand"
            />
            Rechnungsadresse weicht ab
          </label>
        )}
      </fieldset>

      {separateBilling || gift ? (
        <fieldset className="space-y-3">
          <legend className="mb-2 font-display text-lg font-semibold">
            {gift ? "Deine Rechnungsadresse" : "Rechnungsadresse"}
          </legend>
          {address("bill")}
        </fieldset>
      ) : null}

      <fieldset className="space-y-3">
        <legend className="mb-2 font-display text-lg font-semibold">Zahlart</legend>
        {methods.map((m, i) => (
          <label
            key={m.id}
            className="flex cursor-pointer gap-3 rounded-card border border-border p-4 has-checked:border-brand"
          >
            <input
              type="radio"
              name="payment"
              value={m.id}
              defaultChecked={v.payment ? v.payment === m.id : i === 0}
              className="mt-0.5 size-5 accent-brand"
            />
            <span className="space-y-1">
              <span className="block font-medium">{m.label}</span>
              <span className="block text-sm text-muted">{m.description}</span>
            </span>
          </label>
        ))}
      </fieldset>

      <label className="block space-y-1 text-sm">
        <span>Anmerkung zur Bestellung (optional)</span>
        <textarea
          name="note"
          rows={3}
          defaultValue={v.note ?? ""}
          className={INPUT}
          maxLength={1000}
        />
      </label>

      <div className={cx(refreshing && "opacity-60")}>{summary}</div>

      {state.error ? (
        <p role="alert" className="text-sm font-medium text-danger">
          {state.error}
        </p>
      ) : null}

      <div className="space-y-3">
        {digital ? (
          <label className="flex items-start gap-3 rounded-control border border-border p-3 text-sm">
            <input
              type="checkbox"
              name="digitalConsent"
              value="1"
              required
              defaultChecked={Boolean(v.digitalConsent)}
              className="mt-0.5 size-5 shrink-0 accent-brand"
            />
            <span>
              Ich möchte die Downloads sofort nach der Zahlung erhalten. Mir ist bekannt, dass mein
              Widerrufsrecht für diese digitalen Inhalte damit vorzeitig erlischt.
            </span>
          </label>
        ) : null}
        {reviewRequests ? (
          <label className="flex items-start gap-3 p-1 text-sm">
            <input
              type="checkbox"
              name="reviewConsent"
              value="1"
              defaultChecked={Boolean(v.reviewConsent)}
              className="mt-0.5 size-5 shrink-0 accent-brand"
            />
            <span>
              Ich möchte nach der Lieferung per E-Mail um eine Bewertung gebeten werden (höchstens
              eine Erinnerung, Abmeldung jederzeit über den Link in der Mail).
            </span>
          </label>
        ) : null}
        {warranty ? <WarrantyNotice base={base} /> : null}
        <p className="text-xs text-muted">
          Es gelten unsere{" "}
          <a href={`${base}/agb`} target="_blank" className="underline">
            AGB
          </a>
          . Informationen zu deinem Widerrufsrecht findest du in der{" "}
          <a href={`${base}/widerruf`} target="_blank" className="underline">
            Widerrufsbelehrung
          </a>
          , zum Umgang mit deinen Daten in der{" "}
          <a href={`${base}/datenschutz`} target="_blank" className="underline">
            Datenschutzerklärung
          </a>
          .
        </p>
        <button
          type="submit"
          disabled={submitting || refreshing || blocked}
          className="min-h-12 w-full rounded-button bg-brand font-medium text-brand-contrast disabled:opacity-60"
        >
          {submitting
            ? "Bestellung wird angelegt …"
            : subscription
              ? "Zahlungspflichtig abonnieren"
              : "Zahlungspflichtig bestellen"}
        </button>
      </div>
    </form>
  );
}
