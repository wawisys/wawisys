"use client";

import { useActionState } from "react";
import { Button, Field, Input, Textarea } from "@wawisys/ui";
import { saveCampaignAction, type CampaignState } from "../actions";

/** Entwurf bearbeiten; „Testmail an mich“ speichert vorher */
export function CampaignForm({
  campaign,
  limits,
}: {
  limits: { subject: number; preheader: number; body: number; ctaLabel: number };
  campaign: {
    id: string;
    subject: string;
    preheader: string;
    body: string;
    ctaLabel: string;
    ctaHref: string;
  };
}) {
  const [state, action, pending] = useActionState<CampaignState, FormData>(saveCampaignAction, {});
  const v = state.values ?? campaign;
  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="id" value={campaign.id} />
      <Field label="Betreff" htmlFor="subject">
        <Input
          id="subject"
          name="subject"
          defaultValue={v.subject}
          maxLength={limits.subject}
          required
        />
      </Field>
      <Field
        label="Vorschautext (optional)"
        htmlFor="preheader"
        hint="Steht im Postfach hinter dem Betreff."
      >
        <Input
          id="preheader"
          name="preheader"
          defaultValue={v.preheader}
          maxLength={limits.preheader}
        />
      </Field>
      <Field
        label="Text"
        htmlFor="body"
        hint="## Überschrift · **fett** · [Linktext](/produkt/…) · „- “ für Listen · ![Beschreibung](/media/…) für Bilder · Leerzeile trennt Absätze"
      >
        <Textarea
          id="body"
          name="body"
          rows={14}
          defaultValue={v.body}
          maxLength={limits.body}
          className="font-mono text-sm"
        />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Knopf (optional)" htmlFor="ctaLabel" hint="Z. B. „Zum Shop“">
          <Input
            id="ctaLabel"
            name="ctaLabel"
            defaultValue={v.ctaLabel}
            maxLength={limits.ctaLabel}
          />
        </Field>
        <Field label="Ziel des Knopfs" htmlFor="ctaHref" hint="Z. B. /alle oder https://…">
          <Input id="ctaHref" name="ctaHref" defaultValue={v.ctaHref} />
        </Field>
      </div>
      {state.error ? (
        <p role="alert" className="text-sm text-danger">
          {state.error}
        </p>
      ) : state.ok ? (
        <p role="status" className="text-sm text-brand">
          {state.ok}
        </p>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" name="intent" value="save" disabled={pending}>
          Speichern
        </Button>
        <Button type="submit" name="intent" value="test" variant="secondary" disabled={pending}>
          Speichern und Testmail an mich
        </Button>
      </div>
    </form>
  );
}
