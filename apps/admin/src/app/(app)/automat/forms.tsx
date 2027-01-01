"use client";

import { startTransition, useActionState } from "react";
import { BANNER_TEMPLATE_LABELS, BANNER_TEMPLATES, type BannerTemplate } from "@wawisys/db/automat";
import { PROMOTION_SELECTION_TITLE, PROMOTION_TITLE_MAX } from "@wawisys/db/sale";
import { Alert, Button } from "@wawisys/ui";
import {
  bannerImageAction,
  bannerTemplateAction,
  createManualAction,
  createPromotionAction,
  decideRunAction,
  otherBatchAction,
  endSaleAction,
  ownBannerAction,
  scheduleRunAction,
  offerTestMailAction,
  startOfferMailAction,
  stopOfferMailAction,
  testRunAction,
  type AutomatState,
} from "./actions";

/* Kleine Formulare des KI Automaten mit Meldung */

function Message({ state }: { state: AutomatState }) {
  if (state.error) return <Alert tone="danger">{state.error}</Alert>;
  if (state.saved) return <Alert tone="success">{state.saved}</Alert>;
  return null;
}

export function TestRunForm() {
  const [state, action, pending] = useActionState(testRunAction, {});
  return (
    <form action={action} className="space-y-2">
      <Message state={state} />
      <Button type="submit" variant="primary" disabled={pending}>
        {pending ? "Bereitet vor …" : "Testlauf jetzt"}
      </Button>
    </form>
  );
}

export function DecisionForm({ runId, liveText }: { runId: string; liveText: string }) {
  const [state, action, pending] = useActionState(decideRunAction, {});
  return (
    <form action={action} className="space-y-2">
      <input type="hidden" name="runId" value={runId} />
      <Message state={state} />
      <p className="text-sm text-muted">{liveText}</p>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" name="decision" value="approve" disabled={pending}>
          Freigeben
        </Button>
        <Button type="submit" name="decision" value="reject" variant="secondary" disabled={pending}>
          Diese Woche aussetzen
        </Button>
      </div>
    </form>
  );
}

/** „Andere Charge“: nächstbeste Charge, neue Texte und neues Banner */
export function OtherBatchForm({ runId }: { runId: string }) {
  const [state, action, pending] = useActionState(otherBatchAction, {});
  return (
    <form action={action} className="space-y-2">
      <input type="hidden" name="runId" value={runId} />
      <Message state={state} />
      <Button type="submit" variant="primary" disabled={pending}>
        {pending ? "Sucht …" : "Andere Charge"}
      </Button>
    </form>
  );
}

/** „Rabatt beenden“ (Sprint M19): sofort wieder der normale Preis */
export function EndSaleForm({ runId, promotion }: { runId: string; promotion: boolean }) {
  const [state, action, pending] = useActionState(endSaleAction, {});
  return (
    <form action={action} className="space-y-2" data-rabatt-beenden="">
      <input type="hidden" name="runId" value={runId} />
      <Message state={state} />
      <Button type="submit" variant="secondary" disabled={pending}>
        {pending ? "Beendet …" : promotion ? "Aktion jetzt beenden" : "Rabatt jetzt beenden"}
      </Button>
    </form>
  );
}

const TEMPLATE_HINTS: Record<BannerTemplate, string> = {
  side: "Text auf der Shopfarbe, das Foto daneben (am Handy darüber), ganz sichtbar.",
  background: "Foto über die ganze Fläche, Text auf einem abgedunkelten Feld.",
};

/** Vorlage des Banners (Inhaber) */
export function BannerTemplateForm({
  campaignId,
  template,
}: {
  campaignId: string;
  template: BannerTemplate;
}) {
  const [state, action, pending] = useActionState(bannerTemplateAction, {});
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="campaignId" value={campaignId} />
      <Message state={state} />
      <fieldset className="space-y-2">
        <legend className="mb-2 text-sm font-medium">Vorlage</legend>
        {BANNER_TEMPLATES.map((t) => (
          <label
            key={t}
            className="flex min-h-12 cursor-pointer items-start gap-3 rounded-control border border-border px-4 py-3 text-sm"
          >
            <input
              type="radio"
              name="template"
              value={t}
              defaultChecked={template === t}
              className="mt-0.5 size-5 accent-brand"
            />
            <span>
              <span className="font-medium">{BANNER_TEMPLATE_LABELS[t]}</span>
              <span className="block text-muted">{TEMPLATE_HINTS[t]}</span>
            </span>
          </label>
        ))}
      </fieldset>
      <Button type="submit" disabled={pending}>
        {pending ? "Erzeugt Bilder …" : "Vorlage speichern"}
      </Button>
    </form>
  );
}

/** Eigenes Bild statt Produktfoto (Inhaber) */
export function BannerImageForm({ campaignId, custom }: { campaignId: string; custom: boolean }) {
  const [state, action, pending] = useActionState(bannerImageAction, {});
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="campaignId" value={campaignId} />
      <Message state={state} />
      <label className="block text-sm font-medium" htmlFor={`banner-image-${campaignId}`}>
        Eigenes Foto statt des Produktfotos (JPG, PNG, WebP oder AVIF, bis 10 MB)
      </label>
      <input
        id={`banner-image-${campaignId}`}
        name="image"
        type="file"
        accept="image/jpeg,image/png,image/webp,image/avif"
        className="block min-h-11 w-full text-sm"
      />
      <div className="flex flex-wrap gap-2">
        <Button type="submit" variant="primary" disabled={pending}>
          {pending ? "Lädt hoch …" : "Bild hochladen"}
        </Button>
        {custom ? (
          <Button type="submit" name="remove" value="1" variant="secondary" disabled={pending}>
            Wieder das Produktfoto
          </Button>
        ) : null}
      </div>
    </form>
  );
}

/** Termin von Hand (Sprint M16): Start mit Uhrzeit und letzter Angebotstag */
export function ScheduleForm({
  runId,
  liveDay,
  liveHour,
  endsOn,
  minDay,
  maxDay,
}: {
  runId: string;
  liveDay: string;
  liveHour: number;
  endsOn: string;
  minDay: string;
  maxDay: string;
}) {
  const [state, action, pending] = useActionState(scheduleRunAction, {});
  const id = (name: string) => `${name}-${runId}`;
  return (
    <form action={action} className="space-y-3" data-termin="">
      <input type="hidden" name="runId" value={runId} />
      <Message state={state} />
      <div className="grid gap-3 sm:grid-cols-3">
        <label className="space-y-1 text-sm" htmlFor={id("liveDay")}>
          <span className="block font-medium">Live ab</span>
          <input
            id={id("liveDay")}
            name="liveDay"
            type="date"
            required
            defaultValue={liveDay}
            min={minDay}
            max={maxDay}
            className="block min-h-11 w-full rounded-control border border-border bg-surface px-3"
          />
        </label>
        <label className="space-y-1 text-sm" htmlFor={id("liveHour")}>
          <span className="block font-medium">Uhrzeit</span>
          <select
            id={id("liveHour")}
            name="liveHour"
            defaultValue={String(liveHour)}
            className="block min-h-11 w-full rounded-control border border-border bg-surface px-3"
          >
            {Array.from({ length: 24 }, (_, h) => (
              <option key={h} value={h}>
                {h} Uhr
              </option>
            ))}
          </select>
        </label>
        <label className="space-y-1 text-sm" htmlFor={id("endsOn")}>
          <span className="block font-medium">Endet am (bis 23:59 Uhr)</span>
          <input
            id={id("endsOn")}
            name="endsOn"
            type="date"
            required
            defaultValue={endsOn}
            min={minDay}
            className="block min-h-11 w-full rounded-control border border-border bg-surface px-3"
          />
        </label>
      </div>
      <Button type="submit" variant="primary" disabled={pending}>
        {pending ? "Speichert …" : "Termin speichern"}
      </Button>
    </form>
  );
}

export interface MediaChoice {
  basePath: string;
  url: string;
  name: string;
}

/** Fertiges Banner (Sprint M16): hochladen oder aus den Medien wählen, mit Alternativtext */
export function OwnBannerForm({
  campaignId,
  current,
  media,
}: {
  campaignId: string;
  current: { alt: string } | null;
  media: MediaChoice[];
}) {
  const [state, action, pending] = useActionState(ownBannerAction, {});
  const id = (name: string) => `${name}-${campaignId}`;
  return (
    <form action={action} className="space-y-3" data-fertiges-banner-form="">
      <input type="hidden" name="campaignId" value={campaignId} />
      <h3 className="font-medium">Fertiges Banner</h3>
      <p className="text-sm text-muted">
        Ein Banner, das du selbst gestaltet hast (z. B. mit Canva). Es ersetzt das erzeugte Banner
        im Shop, in der Mail und bei Social – so wie es ist. Breite Bilder (etwa 1920 × 800) passen
        am besten. Preis und Rabatt im Bild musst du selbst aktuell halten.
      </p>
      <Message state={state} />
      <label className="block text-sm font-medium" htmlFor={id("own-banner")}>
        Hochladen (JPG, PNG, WebP oder AVIF, bis 10 MB) – landet auch in den Medien
      </label>
      <input
        id={id("own-banner")}
        name="image"
        type="file"
        accept="image/jpeg,image/png,image/webp,image/avif"
        className="block min-h-11 w-full text-sm"
      />
      {media.length > 0 ? (
        <fieldset className="space-y-2">
          <legend className="text-sm font-medium">Oder aus den Medien wählen</legend>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {media.map((m) => (
              <label
                key={m.basePath}
                className="flex cursor-pointer flex-col gap-1 rounded-control border border-border p-2 text-xs has-[:checked]:border-brand"
              >
                {/* eslint-disable-next-line @next/next/no-img-element -- Vorschau aus dem eigenen Speicher */}
                <img
                  src={m.url}
                  alt=""
                  className="aspect-video w-full rounded-control object-cover"
                />
                <span className="flex min-h-11 items-center gap-2">
                  <input
                    type="radio"
                    name="pick"
                    value={m.basePath}
                    className="size-5 accent-brand"
                  />
                  <span className="truncate">{m.name || "ohne Namen"}</span>
                </span>
              </label>
            ))}
          </div>
        </fieldset>
      ) : null}
      <label className="block space-y-1 text-sm" htmlFor={id("own-banner-alt")}>
        <span className="block font-medium">Alternativtext – was steht auf dem Banner?</span>
        <input
          id={id("own-banner-alt")}
          name="alt"
          type="text"
          maxLength={300}
          defaultValue={current?.alt ?? ""}
          placeholder="z. B. Bio-Müsli 30 % günstiger – nur bis Mittwoch"
          className="block min-h-11 w-full rounded-control border border-border bg-surface px-3"
        />
      </label>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={pending}>
          {pending ? "Speichert …" : "Fertiges Banner verwenden"}
        </Button>
        {current ? (
          <Button type="submit" name="remove" value="1" variant="secondary" disabled={pending}>
            Wieder das erzeugte Banner
          </Button>
        ) : null}
      </div>
    </form>
  );
}

/** Angebotsmail: Testmail an mich und Senden an die Abonnenten (mit Rückfrage) */
export function OfferMailForms({
  campaignId,
  canSend,
  recipients,
}: {
  campaignId: string;
  canSend: boolean;
  recipients: number;
}) {
  const [test, testAction, testing] = useActionState(offerTestMailAction, {});
  const [send, sendAction, sending] = useActionState(startOfferMailAction, {});
  return (
    <div className="space-y-3">
      <Message state={test} />
      <Message state={send} />
      <div className="flex flex-wrap gap-2">
        <form action={testAction}>
          <input type="hidden" name="campaignId" value={campaignId} />
          <Button type="submit" variant="primary" disabled={testing}>
            {testing ? "Sendet …" : "Testmail an mich"}
          </Button>
        </form>
        {canSend ? (
          <form
            action={sendAction}
            onSubmit={(event) => {
              if (!window.confirm(`Angebotsmail jetzt an ${recipients} Abonnenten senden?`))
                event.preventDefault();
            }}
          >
            <input type="hidden" name="campaignId" value={campaignId} />
            <Button type="submit" disabled={sending || recipients === 0}>
              {sending ? "Startet …" : `An ${recipients} Abonnenten senden`}
            </Button>
          </form>
        ) : null}
      </div>
    </div>
  );
}

export function StopOfferMailForm({ newsletterId }: { newsletterId: string }) {
  const [state, action, pending] = useActionState(stopOfferMailAction, {});
  return (
    <form action={action} className="space-y-2">
      <input type="hidden" name="newsletterId" value={newsletterId} />
      <Message state={state} />
      <Button type="submit" variant="danger" disabled={pending}>
        {pending ? "Stoppt …" : "Versand stoppen"}
      </Button>
    </form>
  );
}

export interface ManualChoice {
  id: string;
  label: string;
}

const field = "block min-h-11 w-full rounded-control border border-border bg-surface px-3";

interface ScheduleValues {
  percent: number;
  liveDay: string;
  liveHour: number;
  endsOn: string;
  minDay: string;
  maxDay: string;
}

/** Rabatt, Start mit Uhrzeit und Ende; `id` macht die Feld-IDs je Formular eindeutig */
function ScheduleFields({
  id,
  percent,
  liveDay,
  liveHour,
  endsOn,
  minDay,
  maxDay,
}: ScheduleValues & { id: (name: string) => string }) {
  return (
    <div className="grid gap-3 sm:grid-cols-4">
      <label className="space-y-1 text-sm" htmlFor={id("percent")}>
        <span className="block font-medium">Rabatt in %</span>
        <input
          id={id("percent")}
          name="percent"
          type="number"
          inputMode="numeric"
          min={5}
          max={90}
          step={1}
          required
          defaultValue={percent}
          className={field}
        />
      </label>
      <label className="space-y-1 text-sm" htmlFor={id("liveDay")}>
        <span className="block font-medium">Live ab</span>
        <input
          id={id("liveDay")}
          name="liveDay"
          type="date"
          required
          defaultValue={liveDay}
          min={minDay}
          max={maxDay}
          className={field}
        />
      </label>
      <label className="space-y-1 text-sm" htmlFor={id("liveHour")}>
        <span className="block font-medium">Uhrzeit</span>
        <select
          id={id("liveHour")}
          name="liveHour"
          defaultValue={String(liveHour)}
          className={field}
        >
          {Array.from({ length: 24 }, (_, h) => (
            <option key={h} value={h}>
              {h} Uhr
            </option>
          ))}
        </select>
      </label>
      <label className="space-y-1 text-sm" htmlFor={id("endsOn")}>
        <span className="block font-medium">Endet am</span>
        <input
          id={id("endsOn")}
          name="endsOn"
          type="date"
          required
          defaultValue={endsOn}
          min={minDay}
          className={field}
        />
      </label>
    </div>
  );
}

/**
 * Angebot selbst anlegen (Sprint M18): MHD-Charge, Restposten oder befristeter Rabatt (M19),
 * Rabatt, Start und Ende. Eine Charge bzw. einen Artikel wählen; die Liste kommt von der Seite.
 */
export function ManualOfferForm({
  kind,
  choices,
  selected,
  ...schedule
}: ScheduleValues & {
  kind: "mhd" | "remnant" | "sale";
  choices: ManualChoice[];
  /** Vorgewählte Charge bzw. vorgewählter Artikel */
  selected?: string | undefined;
}) {
  const [state, action, pending] = useActionState(createManualAction, {});
  const id = (name: string) => `${name}-${kind}`;
  return (
    <form
      action={action}
      // Ohne Zurücksetzen nach einem Fehler: Charge, Rabatt und Termin bleiben stehen
      onSubmit={(event) => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        startTransition(() => action(data));
      }}
      className="space-y-3"
      data-eigenes-angebot={kind}
    >
      <input type="hidden" name="kind" value={kind} />
      <Message state={state} />
      <label className="block space-y-1 text-sm" htmlFor={id("target")}>
        <span className="block font-medium">{kind === "mhd" ? "Charge" : "Artikel"}</span>
        <select
          id={id("target")}
          name="target"
          required
          className={field}
          defaultValue={selected ?? ""}
        >
          <option value="" disabled>
            {kind === "mhd" ? "Charge wählen …" : "Artikel wählen …"}
          </option>
          {choices.map((c) => (
            <option key={c.id} value={c.id}>
              {c.label}
            </option>
          ))}
        </select>
      </label>
      <ScheduleFields id={id} {...schedule} />
      <Button type="submit" disabled={pending || choices.length === 0}>
        {pending ? "Legt an …" : kind === "sale" ? "Rabatt anlegen" : "Angebot anlegen"}
      </Button>
    </form>
  );
}

export interface PromotionGroup {
  label: string;
  choices: ManualChoice[];
}

/**
 * Rabattaktion (Sprint M20): eine Kategorie, eine Marke oder die in der Artikelliste angekreuzten
 * Artikel (`selection`). Rabatt und Termin wie beim einzelnen Rabatt.
 */
export function PromotionForm({
  groups,
  selection,
  ...schedule
}: ScheduleValues & {
  groups: PromotionGroup[];
  /** IDs der angekreuzten Artikel; leer = Kategorie oder Marke wählen */
  selection: string[];
}) {
  const [state, action, pending] = useActionState(createPromotionAction, {});
  const id = (name: string) => `${name}-promotion`;
  return (
    <form
      action={action}
      // Ohne Zurücksetzen nach einem Fehler: Auswahl, Rabatt und Termin bleiben stehen
      onSubmit={(event) => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        startTransition(() => action(data));
      }}
      className="space-y-3"
      data-rabattaktion=""
    >
      <Message state={state} />
      {selection.length > 0 ? (
        <>
          <input type="hidden" name="scope" value="selection" />
          {selection.map((product) => (
            <input key={product} type="hidden" name="id" value={product} />
          ))}
        </>
      ) : (
        <label className="block space-y-1 text-sm" htmlFor={id("scope")}>
          <span className="block font-medium">Kategorie oder Marke</span>
          <select id={id("scope")} name="scope" required className={field} defaultValue="">
            <option value="" disabled>
              Bitte wählen …
            </option>
            {groups.map((group) => (
              <optgroup key={group.label} label={group.label}>
                {group.choices.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.label}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
        </label>
      )}
      <div className="space-y-1 text-sm">
        <label className="block font-medium" htmlFor={id("title")}>
          Name der Aktion (freiwillig)
        </label>
        <input
          id={id("title")}
          name="title"
          maxLength={PROMOTION_TITLE_MAX}
          className={field}
          aria-describedby={id("title-hint")}
        />
        <p id={id("title-hint")} className="text-muted">
          {`Steht im Banner hinter „20 % auf …“. Leer: ${
            selection.length > 0
              ? `„${PROMOTION_SELECTION_TITLE}“`
              : "Name der Kategorie oder Marke"
          }.`}
        </p>
      </div>
      <ScheduleFields id={id} {...schedule} />
      <Button type="submit" disabled={pending}>
        {pending ? "Legt an …" : "Aktion anlegen"}
      </Button>
    </form>
  );
}
