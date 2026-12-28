"use client";

import { useActionState } from "react";
import { BANNER_TEMPLATE_LABELS, BANNER_TEMPLATES, type BannerTemplate } from "@wawisys/db/automat";
import { Alert, Button } from "@wawisys/ui";
import {
  bannerImageAction,
  bannerTemplateAction,
  decideRunAction,
  otherBatchAction,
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
      <Button type="submit" variant="secondary" disabled={pending}>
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
      <Button type="submit" variant="secondary" disabled={pending}>
        {pending ? "Sucht …" : "Andere Charge"}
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
      <label className="block text-sm font-medium" htmlFor="banner-image">
        Eigenes Bild (JPG, PNG, WebP oder AVIF, bis 10 MB)
      </label>
      <input
        id="banner-image"
        name="image"
        type="file"
        accept="image/jpeg,image/png,image/webp,image/avif"
        className="block min-h-11 w-full text-sm"
      />
      <div className="flex flex-wrap gap-2">
        <Button type="submit" variant="secondary" disabled={pending}>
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
          <Button type="submit" variant="secondary" disabled={testing}>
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
