"use client";

import { useActionState } from "react";
import { formatPriceInput } from "@wawisys/db/catalog";
import {
  CUSTOMER_ACTIONS,
  type CustomerAction,
  type Discount,
  type DiscountStep,
  type FixedSchedule,
  type IntervalUnit,
  type MultiDiscount,
  type PlanGift,
  type PlanShipping,
  type PlanMembership,
  type PlanPrepaid,
  type PlanTrial,
} from "@wawisys/db/subscriptions";
import { Alert, Button, Field, Input } from "@wawisys/ui";
import type { FormState } from "../../../(auth)/actions";
import { savePlanAction, saveSettingsAction } from "./actions";
import { DISCOUNT_TYPES, STEP_ROWS } from "./schema";

const SELECT =
  "min-h-11 w-full rounded-control border border-border bg-surface px-3 text-base sm:text-sm";
const CHECK = "size-5 accent-brand";

const UNITS: Record<IntervalUnit, string> = {
  day: "Tage",
  week: "Wochen",
  month: "Monate",
  year: "Jahre",
};

const SHIPPING: Record<PlanShipping, string> = {
  normal: "Versand wie bei Einmalkäufen (Abo-Preis der Versandzone, falls gesetzt)",
  first_only: "Versand nur bei der ersten Lieferung",
  free: "Versand im Abo immer kostenlos",
};

function Feedback({ state }: { state: FormState }) {
  return (
    <>
      {state.error ? <Alert tone="danger">{state.error}</Alert> : null}
      {state.notice ? <Alert tone="success">{state.notice}</Alert> : null}
    </>
  );
}

export function SettingsForm({
  enabled,
  invoiceMode,
  customerActions,
  reminderDays,
  outOfStock,
  retryDays,
  afterFailure,
  invoiceReminderDays,
  maxPauseDays,
  maxRescheduleDays,
  hasMollie,
}: {
  enabled: boolean;
  invoiceMode: boolean;
  customerActions: CustomerAction[];
  reminderDays: number;
  outOfStock: "skip" | "wait";
  retryDays: number[];
  afterFailure: "pause" | "cancel";
  invoiceReminderDays: number;
  maxPauseDays: number;
  maxRescheduleDays: number;
  hasMollie: boolean;
}) {
  const [state, action, pending] = useActionState<FormState, FormData>(saveSettingsAction, {});
  return (
    <form action={action} className="space-y-4">
      <Feedback state={state} />
      <label className="flex min-h-11 items-center gap-3 font-medium">
        <input type="checkbox" name="enabled" defaultChecked={enabled} className={CHECK} />
        Abos im Shop anbieten
      </label>
      <fieldset className="space-y-2">
        <legend className="text-sm font-medium">Bezahlung</legend>
        <p className="text-sm text-muted">
          {hasMollie
            ? "Abbuchung über Mollie (Karte, SEPA-Lastschrift, PayPal): Kunden erteilen beim ersten Kauf ein Mandat."
            : "Für automatische Abbuchungen unter Einstellungen → Zahlung Mollie verbinden. Bis dahin geht nur der Rechnungsmodus."}
        </p>
        <label className="flex min-h-11 items-center gap-3 text-sm">
          <input
            type="checkbox"
            name="invoiceMode"
            defaultChecked={invoiceMode}
            className={CHECK}
          />
          Rechnungsmodus anbieten: je Lieferung eine Rechnung mit Zahlungslink bzw. Vorkasse
        </label>
      </fieldset>
      <fieldset className="space-y-2">
        <legend className="text-sm font-medium">Verlängerung</legend>
        <Field
          label="Erinnerung Tage vorher"
          htmlFor="reminderDays"
          error={state.fieldErrors?.reminderDays}
        >
          <Input
            id="reminderDays"
            name="reminderDays"
            type="number"
            inputMode="numeric"
            min={0}
            max={14}
            defaultValue={reminderDays}
            className="w-24"
          />
        </Field>
        <p className="text-sm text-muted">
          Mit Betrag und Datum – zugleich die Vorabankündigung für SEPA-Lastschriften. 0 = keine
          Erinnerung.
        </p>
        <p className="pt-2 text-sm">Fehlt Bestand für eine Lieferung:</p>
        <label className="flex min-h-11 items-center gap-3 text-sm">
          <input
            type="radio"
            name="outOfStock"
            value="skip"
            defaultChecked={outOfStock === "skip"}
            className={CHECK}
          />
          Lieferung überspringen und Kunde wie Händler informieren
        </label>
        <label className="flex min-h-11 items-center gap-3 text-sm">
          <input
            type="radio"
            name="outOfStock"
            value="wait"
            defaultChecked={outOfStock === "wait"}
            className={CHECK}
          />
          Täglich erneut versuchen, nach 7 Tagen überspringen
        </label>
      </fieldset>
      <fieldset className="space-y-2">
        <legend className="text-sm font-medium">Wenn eine Abbuchung scheitert</legend>
        <Field
          label="Neue Versuche Tage nach dem Termin"
          htmlFor="retryDays"
          error={state.fieldErrors?.retryDays}
        >
          <Input
            id="retryDays"
            name="retryDays"
            inputMode="numeric"
            defaultValue={retryDays.join(", ")}
            placeholder="1, 3, 7"
            className="w-40"
          />
        </Field>
        <p className="text-sm text-muted">
          Der Kunde bekommt bei jedem Fehlschlag eine Mail mit Link, um seine Zahlungsart zu
          aktualisieren; die Ware bleibt so lange reserviert. Leer = kein neuer Versuch.
        </p>
        <p className="pt-2 text-sm">Nach dem letzten Versuch:</p>
        <label className="flex min-h-11 items-center gap-3 text-sm">
          <input
            type="radio"
            name="afterFailure"
            value="pause"
            defaultChecked={afterFailure === "pause"}
            className={CHECK}
          />
          Abo pausieren – Kunde kann weitermachen
        </label>
        <label className="flex min-h-11 items-center gap-3 text-sm">
          <input
            type="radio"
            name="afterFailure"
            value="cancel"
            defaultChecked={afterFailure === "cancel"}
            className={CHECK}
          />
          Abo beenden
        </label>
        <Field
          label="Zahlungserinnerung im Rechnungsmodus nach Tagen"
          htmlFor="invoiceReminderDays"
          error={state.fieldErrors?.invoiceReminderDays}
        >
          <Input
            id="invoiceReminderDays"
            name="invoiceReminderDays"
            type="number"
            inputMode="numeric"
            min={0}
            max={30}
            defaultValue={invoiceReminderDays}
            className="w-24"
          />
        </Field>
        <p className="text-sm text-muted">0 = keine Erinnerung.</p>
      </fieldset>
      <fieldset className="space-y-2">
        <legend className="text-sm font-medium">Das dürfen Kunden selbst im Kundenportal</legend>
        <div className="grid gap-x-4 sm:grid-cols-2">
          {Object.entries(CUSTOMER_ACTIONS).map(([key, label]) => (
            <label key={key} className="flex min-h-11 items-center gap-3 text-sm">
              <input
                type="checkbox"
                name="customerActions"
                value={key}
                defaultChecked={customerActions.includes(key as CustomerAction)}
                className={CHECK}
              />
              {label}
            </label>
          ))}
        </div>
        <p className="text-sm text-muted">
          Kündigen ist immer möglich – das verlangt der Kündigungsbutton nach § 312k BGB.
        </p>
        <div className="grid gap-x-4 sm:grid-cols-2">
          <Field
            label="Pausieren höchstens Tage"
            htmlFor="maxPauseDays"
            error={state.fieldErrors?.maxPauseDays}
          >
            <Input
              id="maxPauseDays"
              name="maxPauseDays"
              type="number"
              inputMode="numeric"
              min={1}
              max={365}
              defaultValue={maxPauseDays}
              className="w-24"
            />
          </Field>
          <Field
            label="Termin verschieben höchstens Tage"
            htmlFor="maxRescheduleDays"
            error={state.fieldErrors?.maxRescheduleDays}
          >
            <Input
              id="maxRescheduleDays"
              name="maxRescheduleDays"
              type="number"
              inputMode="numeric"
              min={1}
              max={90}
              defaultValue={maxRescheduleDays}
              className="w-24"
            />
          </Field>
        </div>
      </fieldset>
      <Button type="submit" disabled={pending} className="w-full sm:w-auto">
        Einstellungen speichern
      </Button>
    </form>
  );
}

export interface PlanValues {
  id: string;
  name: string;
  intervalUnit: IntervalUnit;
  intervalCount: number;
  discount: Discount;
  discountSteps: DiscountStep[];
  minDeliveries: number | null;
  maxDeliveries: number | null;
  setupFee: number;
  minOrderValue: number | null;
  shipping: PlanShipping;
  active: boolean;
  multiDiscount: MultiDiscount | null;
  gift: PlanGift | null;
  trial: PlanTrial | null;
  fixed: FixedSchedule | null;
  prepaid: PlanPrepaid | null;
  membership: PlanMembership | null;
}

function discountInput(discount: Discount | undefined): string {
  if (!discount || discount.type === "none") return "";
  return discount.type === "percent" ? String(discount.value) : formatPriceInput(discount.value);
}

function DiscountFields({
  prefix,
  typeName,
  valueName,
  values,
}: {
  prefix: string;
  typeName: string;
  valueName: string;
  values: Record<string, string>;
}) {
  return (
    <div className="grid grid-cols-2 gap-2">
      <select
        id={`${prefix}-type`}
        name={typeName}
        defaultValue={values[typeName] ?? "percent"}
        aria-label="Rabattart"
        className={SELECT}
      >
        {Object.entries(DISCOUNT_TYPES).map(([key, label]) => (
          <option key={key} value={key}>
            {label}
          </option>
        ))}
      </select>
      <Input
        id={`${prefix}-value`}
        name={valueName}
        inputMode="decimal"
        className="font-mono"
        aria-label="Rabatt: Prozent oder Betrag in €"
        defaultValue={values[valueName] ?? ""}
        placeholder={prefix === "discount" ? "10" : undefined}
      />
    </div>
  );
}

/** Gespeicherter Plan als Formularwerte (Text wie bei der Eingabe). */
function planFormValues(plan?: PlanValues): Record<string, string> {
  const values: Record<string, string> = {
    name: plan?.name ?? "",
    intervalCount: String(plan?.intervalCount ?? 4),
    intervalUnit: plan?.intervalUnit ?? "week",
    discountType: plan?.discount.type ?? "percent",
    discountValue: discountInput(plan?.discount),
    minDeliveries: plan?.minDeliveries != null ? String(plan.minDeliveries) : "",
    maxDeliveries: plan?.maxDeliveries != null ? String(plan.maxDeliveries) : "",
    setupFee: plan?.setupFee ? formatPriceInput(plan.setupFee) : "",
    minOrderValue: plan?.minOrderValue != null ? formatPriceInput(plan.minOrderValue) : "",
    shipping: plan?.shipping ?? "normal",
    active: plan?.active === false ? "" : "on",
    multiMinLines: plan?.multiDiscount ? String(plan.multiDiscount.minLines) : "",
    multiType: plan?.multiDiscount?.discount.type ?? "percent",
    multiValue: discountInput(plan?.multiDiscount?.discount),
    giftVariantId: plan?.gift?.variantId ?? "",
    giftQuantity: String(plan?.gift?.quantity ?? 1),
    giftDelivery: String(plan?.gift?.delivery ?? 1),
    trialDays: plan?.trial ? String(plan.trial.days) : "",
    trialPercent: plan?.trial ? String(plan.trial.percent) : "100",
    fixedDays: plan?.fixed ? plan.fixed.days.join(", ") : "",
    fixedCutoff: String(plan?.fixed?.cutoffDays ?? 5),
    prepaidDeliveries: plan?.prepaid ? String(plan.prepaid.deliveries) : "",
    prepaidAfter: plan?.prepaid?.after ?? "end",
    memberPercent: plan?.membership ? String(plan.membership.percent) : "",
  };
  for (let i = 0; i < STEP_ROWS; i++) {
    const step = plan?.discountSteps[i];
    values[`stepFrom${i}`] = step ? String(step.from) : "";
    values[`stepType${i}`] = step?.discount.type ?? "percent";
    values[`stepValue${i}`] = discountInput(step?.discount);
  }
  return values;
}

/**
 * Abo-Plan bearbeiten oder (ohne `plan`) anlegen. Nach einem Fehler liefert die Aktion die
 * Eingaben zurück (`state.values`), weil React das Formular nach jeder Aktion zurücksetzt.
 */
export function PlanForm({
  plan,
  products,
  categories,
  gifts,
}: {
  plan?: PlanValues;
  products: AssignmentOption[];
  categories: AssignmentOption[];
  /** Varianten, die als Geschenk wählbar sind */
  gifts: { variantId: string; label: string }[];
}) {
  const [state, action, pending] = useActionState<FormState, FormData>(savePlanAction, {});
  const errors = state.fieldErrors ?? {};
  const values = state.values ?? planFormValues(plan);
  return (
    <form action={action} className="space-y-5">
      {plan ? <input type="hidden" name="id" value={plan.id} /> : null}
      <Feedback state={state} />
      <Field
        label="Name"
        htmlFor="plan-name"
        error={errors.name}
        hint="Sehen Kunden im Shop, z. B. „Alle 4 Wochen“."
      >
        <Input id="plan-name" name="name" defaultValue={values.name} required />
      </Field>
      <Field label="Liefern und abrechnen alle" htmlFor="plan-count" error={errors.intervalCount}>
        <div className="grid grid-cols-2 gap-2">
          <Input
            id="plan-count"
            name="intervalCount"
            inputMode="numeric"
            className="font-mono"
            defaultValue={values.intervalCount}
            required
          />
          <select
            name="intervalUnit"
            defaultValue={values.intervalUnit}
            aria-label="Einheit"
            className={SELECT}
          >
            {Object.entries(UNITS).map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </select>
        </div>
      </Field>
      <fieldset className="space-y-2">
        <legend className="text-sm font-medium">Feste Termine statt Intervall (optional)</legend>
        <p className="text-sm text-muted">
          Z. B. für Zeitschriften: geliefert und abgebucht wird immer an diesen Tagen im Monat. Wer
          nach dem Bestellschluss bestellt, bekommt die erste Lieferung zum übernächsten Termin.
        </p>
        {errors.fixed ? <p className="text-sm text-danger">{errors.fixed}</p> : null}
        <div className="grid grid-cols-2 gap-2">
          <Field label="Tage im Monat" htmlFor="fixed-days" hint="z. B. „1“ oder „1, 15“">
            <Input
              id="fixed-days"
              name="fixedDays"
              inputMode="numeric"
              className="font-mono"
              defaultValue={values.fixedDays}
            />
          </Field>
          <Field label="Bestellschluss Tage vorher" htmlFor="fixed-cutoff">
            <Input
              id="fixed-cutoff"
              name="fixedCutoff"
              inputMode="numeric"
              className="font-mono"
              defaultValue={values.fixedCutoff}
            />
          </Field>
        </div>
      </fieldset>
      <Field
        label="Abo-Rabatt"
        htmlFor="discount-type"
        error={errors.discount}
        hint="Gilt ab der ersten Lieferung. Prozent als ganze Zahl, Beträge in €."
      >
        <DiscountFields
          prefix="discount"
          typeName="discountType"
          valueName="discountValue"
          values={values}
        />
      </Field>
      <fieldset className="space-y-2">
        <legend className="text-sm font-medium">Gestaffelter Rabatt (optional)</legend>
        <p className="text-sm text-muted">
          Ab der genannten Lieferung gilt dieser Rabatt statt des Abo-Rabatts, z. B. ab der 4.
          Lieferung 15 %.
        </p>
        {errors.discountSteps ? (
          <p className="text-sm text-danger">{errors.discountSteps}</p>
        ) : null}
        {Array.from({ length: STEP_ROWS }, (_, i) => {
          return (
            <div key={i} className="grid grid-cols-[6rem_1fr] items-center gap-2">
              <Input
                name={`stepFrom${i}`}
                inputMode="numeric"
                className="font-mono"
                aria-label={`Staffel ${i + 1}: ab Lieferung`}
                placeholder="ab Nr."
                defaultValue={values[`stepFrom${i}`]}
              />
              <DiscountFields
                prefix={`step${i}`}
                typeName={`stepType${i}`}
                valueName={`stepValue${i}`}
                values={values}
              />
            </div>
          );
        })}
      </fieldset>
      <fieldset className="space-y-2">
        <legend className="text-sm font-medium">Probezeit (optional)</legend>
        <p className="text-sm text-muted">
          Die erste Lieferung ist gratis oder günstiger, die zweite kommt nach Ablauf der Probezeit
          zum normalen Preis. Drei Tage vorher bekommt der Kunde eine Mail mit dem neuen Preis.
        </p>
        {errors.trial ? <p className="text-sm text-danger">{errors.trial}</p> : null}
        <div className="grid grid-cols-2 gap-2">
          <Field label="Dauer in Tagen" htmlFor="trial-days">
            <Input
              id="trial-days"
              name="trialDays"
              inputMode="numeric"
              className="font-mono"
              defaultValue={values.trialDays}
            />
          </Field>
          <Field label="Rabatt % (100 = gratis)" htmlFor="trial-percent">
            <Input
              id="trial-percent"
              name="trialPercent"
              inputMode="numeric"
              className="font-mono"
              defaultValue={values.trialPercent}
            />
          </Field>
        </div>
      </fieldset>
      <fieldset className="space-y-2">
        <legend className="text-sm font-medium">Mitgliedschaft (optional)</legend>
        <p className="text-sm text-muted">
          Wer dieses Abo hat, ist Mitglied und bekommt den Rabatt auf Einzelkäufe im ganzen Shop –
          nach einer Kündigung bis zum Ende der bezahlten Zeit. Für den Artikel zum Plan unter
          Artikel → Lieferung „Ohne Versand“ wählen.
        </p>
        {errors.membership ? <p className="text-sm text-danger">{errors.membership}</p> : null}
        <Field label="Mitgliederrabatt %" htmlFor="member-percent">
          <Input
            id="member-percent"
            name="memberPercent"
            inputMode="numeric"
            className="font-mono"
            placeholder="z. B. 15"
            defaultValue={values.memberPercent}
          />
        </Field>
      </fieldset>
      <fieldset className="space-y-2">
        <legend className="text-sm font-medium">Prepaid (optional)</legend>
        <p className="text-sm text-muted">
          Der Kunde bezahlt so viele Lieferungen auf einmal, mit einer Rechnung über den
          Gesamtbetrag. Die Lieferungen kommen danach im Takt ohne Abbuchung. Bei Prepaid-Plänen
          kann der Kunde das Abo auch verschenken.
        </p>
        {errors.prepaid ? <p className="text-sm text-danger">{errors.prepaid}</p> : null}
        <div className="grid grid-cols-2 gap-2">
          <Field label="Lieferungen" htmlFor="prepaid-deliveries">
            <Input
              id="prepaid-deliveries"
              name="prepaidDeliveries"
              inputMode="numeric"
              className="font-mono"
              placeholder="z. B. 6"
              defaultValue={values.prepaidDeliveries}
            />
          </Field>
          <Field label="Danach" htmlFor="prepaid-after">
            <select
              id="prepaid-after"
              name="prepaidAfter"
              defaultValue={values.prepaidAfter}
              className={SELECT}
            >
              <option value="end">Abo endet</option>
              <option value="continue">Weiter je Lieferung</option>
            </select>
          </Field>
        </div>
        <p className="text-xs text-muted">
          Automatisch noch einmal für den ganzen Block abbuchen geht bei Verbrauchern nicht (§ 309
          Nr. 9 BGB). Einen neuen Block kauft der Kunde selbst im Kundenportal; vor der letzten
          bezahlten Lieferung kommt eine Erinnerung per Mail.
        </p>
      </fieldset>
      <fieldset className="space-y-2">
        <legend className="text-sm font-medium">Mehr Rabatt ab mehreren Artikeln (optional)</legend>
        <p className="text-sm text-muted">
          Hat ein Abo so viele verschiedene Artikel, gilt dieser Rabatt – wenn er günstiger ist als
          Abo-Rabatt bzw. Staffel.
        </p>
        {errors.multiDiscount ? (
          <p className="text-sm text-danger">{errors.multiDiscount}</p>
        ) : null}
        <div className="grid grid-cols-[6rem_1fr] items-center gap-2">
          <Input
            name="multiMinLines"
            inputMode="numeric"
            className="font-mono"
            aria-label="Ab so vielen Artikeln"
            placeholder="ab Anz."
            defaultValue={values.multiMinLines}
          />
          <DiscountFields
            prefix="multi"
            typeName="multiType"
            valueName="multiValue"
            values={values}
          />
        </div>
      </fieldset>
      <fieldset className="space-y-2">
        <legend className="text-sm font-medium">Gratis-Geschenk (optional)</legend>
        <p className="text-sm text-muted">
          Liegt der gewählten Lieferung kostenlos bei und wird vom Bestand gebucht. Ist es nicht
          vorrätig, kommt die Lieferung ohne Geschenk. Gilt für Abos, die ab jetzt abgeschlossen
          werden.
        </p>
        {errors.gift ? <p className="text-sm text-danger">{errors.gift}</p> : null}
        <select
          name="giftVariantId"
          defaultValue={values.giftVariantId}
          aria-label="Geschenk"
          className={SELECT}
        >
          <option value="">Kein Geschenk</option>
          {gifts.map((g) => (
            <option key={g.variantId} value={g.variantId}>
              {g.label}
            </option>
          ))}
        </select>
        <div className="grid grid-cols-2 gap-2">
          <Field label="Menge" htmlFor="gift-quantity">
            <Input
              id="gift-quantity"
              name="giftQuantity"
              inputMode="numeric"
              className="font-mono"
              defaultValue={values.giftQuantity}
            />
          </Field>
          <Field label="Zur Lieferung Nr." htmlFor="gift-delivery">
            <Input
              id="gift-delivery"
              name="giftDelivery"
              inputMode="numeric"
              className="font-mono"
              defaultValue={values.giftDelivery}
            />
          </Field>
        </div>
      </fieldset>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field
          label="Mindestlaufzeit in Lieferungen"
          htmlFor="plan-min"
          error={errors.minDeliveries}
          hint="Leer = jederzeit zur nächsten Lieferung kündbar. Höchstens 24 Monate."
        >
          <Input
            id="plan-min"
            name="minDeliveries"
            inputMode="numeric"
            className="font-mono"
            defaultValue={values.minDeliveries}
          />
        </Field>
        <Field
          label="Endet nach Lieferungen"
          htmlFor="plan-max"
          error={errors.maxDeliveries}
          hint="Leer = unbefristet."
        >
          <Input
            id="plan-max"
            name="maxDeliveries"
            inputMode="numeric"
            className="font-mono"
            defaultValue={values.maxDeliveries}
          />
        </Field>
        <Field
          label="Einrichtungsgebühr €"
          htmlFor="plan-fee"
          error={errors.setupFee}
          hint="Einmalig mit der ersten Bestellung. Leer = keine."
        >
          <Input
            id="plan-fee"
            name="setupFee"
            inputMode="decimal"
            className="font-mono"
            defaultValue={values.setupFee}
          />
        </Field>
        <Field
          label="Mindestbestellwert je Lieferung €"
          htmlFor="plan-min-value"
          error={errors.minOrderValue}
          hint="Leer = keiner."
        >
          <Input
            id="plan-min-value"
            name="minOrderValue"
            inputMode="decimal"
            className="font-mono"
            defaultValue={values.minOrderValue}
          />
        </Field>
      </div>
      <Field label="Versand" htmlFor="plan-shipping" error={errors.shipping}>
        <select
          id="plan-shipping"
          name="shipping"
          defaultValue={values.shipping}
          className={SELECT}
        >
          {Object.entries(SHIPPING).map(([key, label]) => (
            <option key={key} value={key}>
              {label}
            </option>
          ))}
        </select>
      </Field>
      <label className="flex min-h-11 items-center gap-3 text-sm">
        <input
          type="checkbox"
          name="active"
          defaultChecked={values.active === "on"}
          className={CHECK}
        />
        Aktiv – im Shop anbieten
      </label>
      <div className="space-y-4 border-t border-border pt-5">
        <h2 className="font-medium">Gilt für</h2>
        <AssignmentFields products={products} categories={categories} values={state.values} />
      </div>
      <Button type="submit" disabled={pending} className="w-full sm:w-auto">
        {plan ? "Abo-Plan speichern" : "Abo-Plan anlegen"}
      </Button>
    </form>
  );
}

export interface AssignmentOption {
  id: string;
  label: string;
  assigned: boolean;
  subscriptionOnly?: boolean;
  /** Nur bei Artikeln mit mehreren Varianten: einzeln wählbar */
  variants?: { id: string; label: string; assigned: boolean }[];
}

/**
 * Artikel und Kategorien, für die der Plan gilt – Teil des Plan-Formulars, gespeichert mit ihm.
 * Nach einem Eingabefehler kommt die Auswahl aus `values` zurück (als Liste mit Kommas).
 */
function AssignmentFields({
  products,
  categories,
  values,
}: {
  products: AssignmentOption[];
  categories: AssignmentOption[];
  values?: Record<string, string>;
}) {
  const chosen = (name: string) =>
    values && name in values ? new Set(values[name]!.split(",").filter(Boolean)) : null;
  const productIds = chosen("productIds");
  const categoryIds = chosen("categoryIds");
  const only = chosen("subscriptionOnly");
  const variantIds = chosen("variantIds");
  return (
    <div className="space-y-4">
      {categories.length > 0 ? (
        <fieldset className="space-y-1">
          <legend className="text-sm font-medium">Ganze Kategorien</legend>
          <div className="grid gap-x-4 sm:grid-cols-2">
            {categories.map((c) => (
              <label key={c.id} className="flex min-h-11 items-center gap-3 text-sm">
                <input
                  type="checkbox"
                  name="categoryIds"
                  value={c.id}
                  defaultChecked={categoryIds ? categoryIds.has(c.id) : c.assigned}
                  className={CHECK}
                />
                {c.label}
              </label>
            ))}
          </div>
        </fieldset>
      ) : null}
      <fieldset className="space-y-1">
        <legend className="text-sm font-medium">Einzelne Artikel</legend>
        {products.length === 0 ? (
          <p className="text-sm text-muted">Noch keine Artikel angelegt.</p>
        ) : (
          <ul className="max-h-96 divide-y divide-border overflow-y-auto rounded-control border border-border">
            {products.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center justify-between gap-x-4 px-3">
                <label className="flex min-h-11 flex-1 items-center gap-3 text-sm">
                  <input
                    type="checkbox"
                    name="productIds"
                    value={p.id}
                    defaultChecked={productIds ? productIds.has(p.id) : p.assigned}
                    className={CHECK}
                  />
                  {p.label}
                </label>
                <label className="flex min-h-11 items-center gap-2 text-sm text-muted">
                  <input
                    type="checkbox"
                    name="subscriptionOnly"
                    value={p.id}
                    defaultChecked={only ? only.has(p.id) : p.subscriptionOnly}
                    className={CHECK}
                  />
                  nur im Abo
                </label>
                {p.variants ? (
                  <VariantChoices
                    variants={p.variants}
                    isChecked={(v) => (variantIds ? variantIds.has(v.id) : v.assigned)}
                  />
                ) : null}
              </li>
            ))}
          </ul>
        )}
        <p className="text-sm text-muted">
          „Nur im Abo“ gilt für den Artikel: Er ist dann nicht mehr einzeln kaufbar. Gespeichert
          wird es nur bei angehakten Artikeln. Ist ein Artikel angehakt, gilt der Plan für alle
          seine Varianten; sonst nur für die unter „Nur bestimmte Varianten“ angehakten.
        </p>
      </fieldset>
    </div>
  );
}

/** „Nur bestimmte Varianten“ unter einem Artikel; offen, wenn schon welche gewählt sind */
function VariantChoices({
  variants,
  isChecked,
}: {
  variants: { id: string; label: string; assigned: boolean }[];
  isChecked: (variant: { id: string; assigned: boolean }) => boolean;
}) {
  const chosen = variants.filter(isChecked).length;
  return (
    <details className="w-full pb-2" open={chosen > 0}>
      <summary className="flex min-h-11 cursor-pointer items-center text-sm text-muted">
        Nur bestimmte Varianten{chosen > 0 ? ` (${chosen} gewählt)` : ` (${variants.length})`}
      </summary>
      <div className="grid gap-x-4 pl-8 sm:grid-cols-2">
        {variants.map((v) => (
          <label key={v.id} className="flex min-h-11 items-center gap-3 text-sm">
            <input
              type="checkbox"
              name="variantIds"
              value={v.id}
              defaultChecked={isChecked(v)}
              className={CHECK}
            />
            {v.label}
          </label>
        ))}
      </div>
    </details>
  );
}
