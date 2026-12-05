"use client";

import { useActionState, useEffect, useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { formatPrice } from "@wawisys/db/catalog";
import { X } from "lucide-react";
import type { CustomerAction } from "@wawisys/db/subscriptions";
import {
  addOneTimeAction,
  addressAction,
  boxAction,
  cancelAction,
  intervalAction,
  mandateAction,
  pauseAction,
  prepaidAction,
  quantityAction,
  removeOneTimeAction,
  rescheduleAction,
  retentionAction,
  skipAction,
  swapAction,
  type ActionState,
} from "../actions";

/*
 * Aktionen im Kundenportal (Sprint S4): je Aktion ein Knopf, das Formular öffnet sich auf dem
 * Handy als Blatt von unten. Nach einer Änderung lädt die Seite die Daten neu.
 */

type Kind =
  | "skip"
  | "reschedule"
  | "pause"
  | "interval"
  | "quantity"
  | "swap"
  | "oneTime"
  | "address"
  | "payment"
  | "prepaid"
  | "box"
  | "cancel";

interface Choice {
  variantId: string;
  label: string;
  price: number;
}

const INPUT = "min-h-11 w-full rounded-control border border-border bg-surface px-3 py-2 text-base";
const BUTTON = "shop-button min-h-12 w-full rounded-button font-medium disabled:opacity-60";

/** Kündigungsgrund mit dem Angebot, das gerade passt (S6) */
interface Reason {
  id: string;
  label: string;
  offer: {
    title: string;
    text: string;
    plans: { id: string; label: string; total: number | null }[];
  } | null;
}

interface Props {
  number: number;
  reasons: Reason[];
  allowed: CustomerAction[];
  running: boolean;
  active: boolean;
  canChangeAddress: boolean;
  canCancel: boolean;
  locked: boolean;
  nextAt: string | null;
  tomorrow: string;
  lastReschedule: string | null;
  lastPause: string;
  address: Record<
    "name" | "company" | "street" | "street2" | "postalCode" | "city" | "country",
    string
  >;
  lines: { id: string; label: string; quantity: number }[];
  plans: { id: string; label: string; total: number | null }[];
  swap: Choice[];
  oneTime: Choice[];
  pending: { id: string; label: string; quantity: number; price: number }[];
  canUpdatePayment: boolean;
  /** Abo bucht per Mandat ab (sonst Rechnungsmodus) */
  charge: boolean;
  /** Prepaid (S7): weitere Lieferungen kaufen – Anzahl und Betrag mit Versand */
  prepaidOffer: { deliveries: number; total: number | null } | null;
  /** Nächste Lieferung ist schon bezahlt (Überspringen verschiebt sie nur) */
  prepaidCovered: boolean;
  /** Abo-Boxen zum Selbstzusammenstellen (S7) */
  boxes: {
    lineId: string;
    count: number;
    selection: { variantId: string; quantity: number }[];
    options: { variantId: string; title: string; stock: number }[];
  }[];
}

/** Box neu zusammenstellen: Mengen je Artikel, genau `count` zusammen */
function BoxPicker({ box }: { box: Props["boxes"][number] }) {
  const [picks, setPicks] = useState<Record<string, number>>(
    Object.fromEntries(box.selection.map((s) => [s.variantId, s.quantity])),
  );
  const total = Object.values(picks).reduce((sum, n) => sum + n, 0);
  const set = (id: string, delta: number) =>
    setPicks((c) => ({ ...c, [id]: Math.max(0, (c[id] ?? 0) + delta) }));
  return (
    <div className="space-y-2">
      <input type="hidden" name="lineId" value={box.lineId} />
      <p className="text-sm font-medium" aria-live="polite">
        {total} von {box.count} gewählt
      </p>
      <ul className="divide-y divide-border rounded-control border border-border">
        {box.options.map((o) => {
          const n = picks[o.variantId] ?? 0;
          return (
            <li key={o.variantId} className="flex items-center gap-2 px-3 py-1 text-sm">
              <input type="hidden" name={`pick:${o.variantId}`} value={n} />
              <span className="min-w-0 flex-1">
                {o.title}
                {o.stock <= 0 ? <span className="text-muted"> · ausverkauft</span> : null}
              </span>
              <button
                type="button"
                aria-label={`${o.title} weniger`}
                disabled={n === 0}
                onClick={() => set(o.variantId, -1)}
                className="inline-flex size-11 items-center justify-center rounded-button border border-border disabled:opacity-40"
              >
                −
              </button>
              <span className="w-6 text-center tabular-nums">{n}</span>
              <button
                type="button"
                aria-label={`${o.title} mehr`}
                disabled={total >= box.count || n >= o.stock}
                onClick={() => set(o.variantId, 1)}
                className="inline-flex size-11 items-center justify-center rounded-button border border-border disabled:opacity-40"
              >
                +
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function Sheet({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const panel = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  });
  useEffect(() => {
    panel.current?.querySelector<HTMLElement>("input, textarea, button[type=submit]")?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close.current();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center">
      <button
        type="button"
        aria-label="Schließen"
        className="absolute inset-0 bg-ink/40"
        onClick={onClose}
      />
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="relative max-h-[90dvh] w-full max-w-lg space-y-4 overflow-y-auto rounded-t-card bg-surface p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] shadow-xl sm:rounded-card"
      >
        <div className="flex items-center justify-between">
          <h2 className="font-display text-xl font-semibold">{title}</h2>
          <button
            type="button"
            aria-label="Schließen"
            onClick={onClose}
            className="inline-flex size-11 items-center justify-center"
          >
            <X aria-hidden className="size-5" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

function ActionForm({
  action,
  number,
  submit,
  onDone,
  children,
  danger,
}: {
  action: (prev: ActionState, form: FormData) => Promise<ActionState>;
  number: number;
  submit: string;
  onDone: (notice: string) => void;
  children?: ReactNode;
  danger?: boolean;
}) {
  const [state, run, pending] = useActionState<ActionState, FormData>(action, {});
  const done = useRef(onDone);
  useEffect(() => {
    done.current = onDone;
  });
  useEffect(() => {
    if (state.notice) done.current(state.notice);
  }, [state.notice]);
  return (
    <form action={run} className="space-y-4">
      <input type="hidden" name="number" value={number} />
      {children}
      {state.error ? (
        <p role="alert" className="text-sm font-medium text-danger">
          {state.error}
        </p>
      ) : null}
      <button
        type="submit"
        disabled={pending}
        className={
          danger
            ? "min-h-12 w-full rounded-button bg-brand font-medium text-brand-contrast disabled:opacity-60"
            : BUTTON
        }
      >
        {pending ? "Einen Moment …" : submit}
      </button>
    </form>
  );
}

export function PortalActions(props: Props) {
  const router = useRouter();
  const [open, setOpen] = useState<Kind | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const done = (text: string) => {
    setOpen(null);
    setNotice(text);
    router.refresh();
  };
  const can = (a: CustomerAction) => props.allowed.includes(a);
  const buttons: [Kind, string, boolean][] = [
    ["skip", "Nächste Lieferung überspringen", props.running && !props.locked && can("skip")],
    ["reschedule", "Termin verschieben", props.running && !props.locked && can("reschedule")],
    ["pause", "Pausieren", props.active && !props.locked && can("pause")],
    [
      "interval",
      "Intervall ändern",
      props.running && !props.locked && props.plans.length > 0 && can("changeInterval"),
    ],
    ["quantity", "Menge ändern", props.canChangeAddress && can("changeQuantity")],
    ["swap", "Artikel tauschen", props.canChangeAddress && props.swap.length > 1 && can("swap")],
    [
      "oneTime",
      props.pending.length > 0 ? `Einmal-Artikel (${props.pending.length})` : "Einmal-Artikel dazu",
      props.running && can("addOneTime"),
    ],
    ["box", "Box neu zusammenstellen", props.canChangeAddress && props.boxes.length > 0],
    ["address", "Lieferadresse ändern", props.canChangeAddress && can("changeAddress")],
    [
      "prepaid",
      props.prepaidOffer ? `${props.prepaidOffer.deliveries} weitere Lieferungen kaufen` : "",
      props.prepaidOffer !== null,
    ],
    ["payment", "Zahlungsart ändern", props.canUpdatePayment],
    ["cancel", "Abo kündigen", props.canCancel],
  ];
  const visible = buttons.filter(([, , show]) => show);
  const titles = {
    ...(Object.fromEntries(buttons.map(([k, label]) => [k, label])) as Record<Kind, string>),
    oneTime: "Einmal-Artikel zur nächsten Lieferung",
  };
  const lineSelect = (
    <label className="block space-y-1 text-sm">
      <span>Position</span>
      <select name="lineId" className={INPUT} defaultValue={props.lines[0]?.id}>
        {props.lines.map((l) => (
          <option key={l.id} value={l.id}>
            {l.quantity} × {l.label}
          </option>
        ))}
      </select>
    </label>
  );

  return (
    <section aria-label="Abo ändern" className="space-y-3">
      {notice ? (
        <p role="status" className="rounded-card border border-success p-3 text-sm">
          {notice}
        </p>
      ) : null}
      {visible.length > 0 ? (
        <div className="grid gap-2 sm:grid-cols-2">
          {visible.map(([kind, label]) => (
            <button
              key={kind}
              type="button"
              onClick={() => setOpen(kind)}
              className={`min-h-12 rounded-button border-2 px-4 text-left font-medium ${
                kind === "cancel" ? "border-border text-muted" : "border-text"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      ) : null}

      {open ? (
        <Sheet title={titles[open]} onClose={() => setOpen(null)}>
          {open === "skip" ? (
            <ActionForm
              action={skipAction}
              number={props.number}
              submit="Überspringen"
              onDone={done}
            >
              <p className="text-sm text-muted">
                {props.prepaidCovered
                  ? "Die nächste Lieferung fällt aus. Sie ist schon bezahlt und geht dir nicht verloren – deine bezahlten Lieferungen kommen im gewohnten Takt danach."
                  : "Die nächste Lieferung fällt aus und wird nicht berechnet. Danach geht es im gewohnten Takt weiter."}
              </p>
            </ActionForm>
          ) : null}
          {open === "box"
            ? props.boxes.map((box) => (
                <ActionForm
                  key={box.lineId}
                  action={boxAction}
                  number={props.number}
                  submit="Auswahl speichern"
                  onDone={done}
                >
                  <BoxPicker box={box} />
                  <p className="text-sm text-muted">
                    {props.locked
                      ? "Die nächste Lieferung ist schon bestellt – die neue Auswahl gilt ab der übernächsten."
                      : "Gilt ab der nächsten Lieferung."}
                  </p>
                </ActionForm>
              ))
            : null}
          {open === "prepaid" && props.prepaidOffer ? (
            <ActionForm
              action={prepaidAction}
              number={props.number}
              submit={`Zahlungspflichtig für ${
                props.prepaidOffer.total === null ? "–" : formatPrice(props.prepaidOffer.total)
              } kaufen`}
              onDone={done}
            >
              <p className="text-sm text-muted">
                {props.prepaidOffer.deliveries} weitere Lieferungen im gewohnten Takt, im Anschluss
                an die schon bezahlten.{" "}
                {props.charge
                  ? "Wir buchen den Betrag mit der ersten dieser Lieferungen über deine hinterlegte Zahlungsart ab"
                  : "Die Rechnung kommt mit der ersten dieser Lieferungen"}
                ; ein paar Tage vorher erinnern wir dich. Bis dahin kannst du es dir anders
                überlegen und kündigen.
              </p>
            </ActionForm>
          ) : null}
          {open === "reschedule" ? (
            <ActionForm
              action={rescheduleAction}
              number={props.number}
              submit="Termin verschieben"
              onDone={done}
            >
              <input type="hidden" name="timeOf" value={props.nextAt ?? ""} />
              <label className="block space-y-1 text-sm">
                <span>Neuer Termin</span>
                <input
                  type="date"
                  name="date"
                  required
                  min={props.tomorrow}
                  max={props.lastReschedule ?? undefined}
                  className={INPUT}
                />
              </label>
              <p className="text-sm text-muted">Die folgenden Lieferungen richten sich danach.</p>
            </ActionForm>
          ) : null}
          {open === "pause" ? (
            <ActionForm action={pauseAction} number={props.number} submit="Pausieren" onDone={done}>
              <input type="hidden" name="timeOf" value={props.nextAt ?? ""} />
              <label className="block space-y-1 text-sm">
                <span>Pausieren bis</span>
                <input
                  type="date"
                  name="until"
                  required
                  min={props.tomorrow}
                  max={props.lastPause}
                  className={INPUT}
                />
              </label>
              <p className="text-sm text-muted">
                Bis dahin wird nichts geliefert und nichts abgebucht. An diesem Tag kommt die
                nächste Lieferung.
              </p>
            </ActionForm>
          ) : null}
          {open === "interval" ? (
            <ActionForm
              action={intervalAction}
              number={props.number}
              submit="Intervall ändern"
              onDone={done}
            >
              <fieldset className="space-y-1">
                <legend className="text-sm">Neues Intervall</legend>
                {props.plans.map((p, i) => (
                  <label key={p.id} className="flex min-h-11 items-center gap-3 text-sm">
                    <input
                      type="radio"
                      name="planId"
                      value={p.id}
                      defaultChecked={i === 0}
                      className="size-5 accent-brand"
                    />
                    <span className="flex-1">{p.label}</span>
                    {p.total !== null ? (
                      <span className="tabular-nums text-muted">
                        {formatPrice(p.total)} je Lieferung
                      </span>
                    ) : null}
                  </label>
                ))}
              </fieldset>
              <p className="text-sm text-muted">
                Die nächste Lieferung bleibt an ihrem Termin, danach geht es im neuen Takt weiter.
                Preis und Rabatt richten sich nach dem neuen Intervall.
              </p>
            </ActionForm>
          ) : null}
          {open === "quantity" ? (
            <ActionForm
              action={quantityAction}
              number={props.number}
              submit="Speichern"
              onDone={done}
            >
              {lineSelect}
              <label className="block space-y-1 text-sm">
                <span>Menge je Lieferung</span>
                <input
                  type="number"
                  name="quantity"
                  inputMode="numeric"
                  min={1}
                  max={99}
                  required
                  defaultValue={props.lines[0]?.quantity ?? 1}
                  className={INPUT}
                />
              </label>
            </ActionForm>
          ) : null}
          {open === "swap" ? (
            <ActionForm action={swapAction} number={props.number} submit="Tauschen" onDone={done}>
              {lineSelect}
              <label className="block space-y-1 text-sm">
                <span>Stattdessen</span>
                <select name="variantId" required className={INPUT}>
                  {props.swap.map((o) => (
                    <option key={o.variantId} value={o.variantId}>
                      {o.label} – {formatPrice(o.price)}
                    </option>
                  ))}
                </select>
              </label>
              <p className="text-sm text-muted">
                Es gilt der heutige Preis des neuen Artikels, dazu dein Abo-Rabatt.
              </p>
            </ActionForm>
          ) : null}
          {open === "oneTime" ? (
            <div className="space-y-6">
              {props.pending.length > 0 ? (
                <ul className="divide-y divide-border text-sm">
                  {props.pending.map((p) => (
                    <li key={p.id} className="flex items-center justify-between gap-3 py-2">
                      <span>
                        {p.quantity} × {p.label}
                        <span className="text-muted"> · {formatPrice(p.price * p.quantity)}</span>
                      </span>
                      <RemoveButton itemId={p.id} number={props.number} onDone={done} />
                    </li>
                  ))}
                </ul>
              ) : null}
              <ActionForm
                action={addOneTimeAction}
                number={props.number}
                submit="Zur nächsten Lieferung legen"
                onDone={done}
              >
                <label className="block space-y-1 text-sm">
                  <span>Artikel</span>
                  <select name="variantId" required className={INPUT}>
                    {props.oneTime.map((o) => (
                      <option key={o.variantId} value={o.variantId}>
                        {o.label} – {formatPrice(o.price)}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="block space-y-1 text-sm">
                  <span>Menge</span>
                  <input
                    type="number"
                    name="quantity"
                    inputMode="numeric"
                    min={1}
                    max={20}
                    defaultValue={1}
                    required
                    className={INPUT}
                  />
                </label>
                <p className="text-sm text-muted">
                  Kommt einmalig mit der nächsten Lieferung und wird mit ihr berechnet – ohne
                  Abo-Rabatt.
                </p>
              </ActionForm>
            </div>
          ) : null}
          {open === "payment" ? (
            <ActionForm
              action={mandateAction}
              number={props.number}
              submit="Weiter zu Mollie"
              onDone={done}
            >
              <p className="text-sm text-muted">
                Du bestätigst deine neue Zahlungsart bei Mollie mit einer Zahlung über 0,01 €. Den
                Cent erstatten wir dir sofort zurück.{" "}
                {props.charge
                  ? "Künftige Lieferungen buchen wir dann über die neue Zahlungsart ab."
                  : "Danach buchen wir künftige Lieferungen automatisch ab, statt dir eine Rechnung zu schicken."}
              </p>
            </ActionForm>
          ) : null}
          {open === "address" ? (
            <ActionForm
              action={addressAction}
              number={props.number}
              submit="Speichern"
              onDone={done}
            >
              <input type="hidden" name="country" value={props.address.country} />
              {(
                [
                  ["name", "Name", "name"],
                  ["company", "Firma (optional)", "organization"],
                  ["street", "Straße und Hausnummer", "address-line1"],
                  ["street2", "Adresszusatz (optional)", "address-line2"],
                  ["postalCode", "PLZ", "postal-code"],
                  ["city", "Ort", "address-level2"],
                ] as const
              ).map(([name, label, auto]) => (
                <label key={name} className="block space-y-1 text-sm">
                  <span>{label}</span>
                  <input
                    name={name}
                    autoComplete={auto}
                    defaultValue={props.address[name]}
                    className={INPUT}
                  />
                </label>
              ))}
              <p className="text-sm text-muted">
                Das Lieferland bleibt gleich. Für ein anderes Land schreib uns bitte kurz.
              </p>
            </ActionForm>
          ) : null}
          {open === "cancel" ? (
            <CancelFlow number={props.number} reasons={props.reasons} onDone={done} />
          ) : null}
        </Sheet>
      ) : null}
    </section>
  );
}

/**
 * Kündigen in zwei Schritten (S6): Grund wählen, dann – falls der Shop eins hinterlegt hat – ein
 * Angebot. „Nein danke, jetzt kündigen“ steht gleich groß daneben; der Kündigungsbutton im
 * Fuß des Shops (§ 312k BGB) zeigt keine Angebote.
 */
function CancelFlow({
  number,
  reasons,
  onDone,
}: {
  number: number;
  reasons: Reason[];
  onDone: (notice: string) => void;
}) {
  const [reasonId, setReasonId] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [step, setStep] = useState<"reason" | "offer">("reason");
  const reason = reasons.find((r) => r.id === reasonId) ?? null;
  const fields = (
    <>
      <input type="hidden" name="reasonId" value={reasonId ?? ""} />
      <input type="hidden" name="note" value={note} />
    </>
  );

  if (step === "offer" && reason?.offer) {
    const offer = reason.offer;
    return (
      <div className="space-y-4">
        <div className="space-y-1 rounded-card border-2 border-brand p-4">
          <p className="font-display text-lg font-semibold">{offer.title}</p>
          <p className="text-sm">{offer.text}</p>
        </div>
        <ActionForm
          action={retentionAction}
          number={number}
          submit="Angebot annehmen"
          onDone={onDone}
        >
          {fields}
          {offer.plans.length > 0 ? (
            <fieldset className="space-y-1">
              <legend className="text-sm">Neues Intervall</legend>
              {offer.plans.map((p, i) => (
                <label key={p.id} className="flex min-h-11 items-center gap-3 text-sm">
                  <input
                    type="radio"
                    name="planId"
                    value={p.id}
                    defaultChecked={i === 0}
                    className="size-5 accent-brand"
                  />
                  <span className="flex-1">{p.label}</span>
                  {p.total !== null ? (
                    <span className="tabular-nums text-muted">
                      {formatPrice(p.total)} je Lieferung
                    </span>
                  ) : null}
                </label>
              ))}
            </fieldset>
          ) : null}
        </ActionForm>
        <ActionForm
          action={cancelAction}
          number={number}
          submit="Nein danke, jetzt kündigen"
          onDone={onDone}
          danger
        >
          {fields}
        </ActionForm>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted">
        Ordentliche Kündigung zum nächstmöglichen Zeitpunkt. Du bekommst eine Eingangsbestätigung
        per Mail.
      </p>
      <fieldset className="space-y-1">
        <legend className="text-sm">Warum möchtest du kündigen? (optional, hilft dem Shop)</legend>
        {reasons.map((r) => (
          <label key={r.id} className="flex min-h-11 items-center gap-3 text-sm">
            <input
              type="radio"
              name="reason"
              value={r.id}
              checked={reasonId === r.id}
              onChange={() => setReasonId(r.id)}
              className="size-5 accent-brand"
            />
            <span>{r.label}</span>
          </label>
        ))}
      </fieldset>
      {reasonId === "other" ? (
        <label className="block space-y-1 text-sm">
          <span>Magst du uns sagen, warum?</span>
          <textarea
            value={note}
            onChange={(e) => setNote(e.target.value)}
            rows={3}
            maxLength={2000}
            className={INPUT}
          />
        </label>
      ) : null}
      {reason?.offer ? (
        <button type="button" onClick={() => setStep("offer")} className={BUTTON}>
          Weiter
        </button>
      ) : (
        <ActionForm
          action={cancelAction}
          number={number}
          submit="Jetzt kündigen"
          onDone={onDone}
          danger
        >
          {fields}
        </ActionForm>
      )}
    </div>
  );
}

/** Vorgemerkten Einmal-Artikel entfernen */
function RemoveButton({
  itemId,
  number,
  onDone,
}: {
  itemId: string;
  number: number;
  onDone: (notice: string) => void;
}) {
  const [state, run, pending] = useActionState<ActionState, FormData>(removeOneTimeAction, {});
  const done = useRef(onDone);
  useEffect(() => {
    done.current = onDone;
  });
  useEffect(() => {
    if (state.notice) done.current(state.notice);
  }, [state.notice]);
  return (
    <form action={run}>
      <input type="hidden" name="number" value={number} />
      <input type="hidden" name="itemId" value={itemId} />
      <button
        type="submit"
        disabled={pending}
        className="inline-flex min-h-11 items-center text-sm text-muted underline"
      >
        Entfernen
      </button>
      {state.error ? <span className="block text-xs text-danger">{state.error}</span> : null}
    </form>
  );
}
