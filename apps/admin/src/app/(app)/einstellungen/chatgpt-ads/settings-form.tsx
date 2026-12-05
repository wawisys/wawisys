"use client";

import { useActionState, type ReactNode } from "react";
import { Alert, Button, Card, Field, Input } from "@wawisys/ui";
import { saveChatgptAdsAction, type ChatgptAdsFormState } from "./actions";

export interface SettingsFormValues {
  feedEnabled: boolean;
  feedBrand: string;
  conversionsEnabled: boolean;
  pixelId: string;
  pixelOrder: boolean;
  serverEnabled: boolean;
  hasApiKey: boolean;
  sendOn: string[];
  validateOnly: boolean;
  consentRequired: boolean;
  consentCategory: string;
}

const STATUS = [
  { value: "paid", label: "Bezahlt" },
  { value: "shipped", label: "Versendet" },
  { value: "new", label: "Neu (z. B. Vorkasse)" },
];

function Check({
  name,
  value,
  defaultChecked,
  children,
}: {
  name: string;
  value?: string;
  defaultChecked: boolean;
  children: ReactNode;
}) {
  return (
    <label className="flex min-h-11 items-center gap-3 text-sm">
      <input
        type="checkbox"
        name={name}
        value={value ?? "on"}
        defaultChecked={defaultChecked}
        className="size-5 shrink-0 accent-brand"
      />
      <span>{children}</span>
    </label>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <fieldset className="space-y-3 border-t border-border pt-4 first:border-t-0 first:pt-0">
      <legend className="mb-1 font-medium">{title}</legend>
      {children}
    </fieldset>
  );
}

const code = "rounded border border-border bg-bg px-1 font-mono text-xs";

export function SettingsForm({
  initial,
  bannerNote,
}: {
  initial: SettingsFormValues;
  /** Hinweis zur Cookie-Leiste (erkannt, fehlt, Kategorie unbekannt) */
  bannerNote: ReactNode;
}) {
  const [state, action, pending] = useActionState<ChatgptAdsFormState, FormData>(
    saveChatgptAdsAction,
    {},
  );
  const err = state.fieldErrors ?? {};

  return (
    <form action={action} className="space-y-6">
      {state.error ? <Alert tone="danger">{state.error}</Alert> : null}
      {state.notice ? <Alert tone="success">{state.notice}</Alert> : null}

      <Card className="space-y-4">
        <h2 className="text-lg font-semibold">Produktfeed</h2>
        <Check name="feedEnabled" defaultChecked={initial.feedEnabled}>
          Feed-Adresse ausliefern
        </Check>
        <Field
          label="Marke"
          htmlFor="feedBrand"
          error={err.feedBrand}
          hint="Spalte „brand“. Leer lassen, dann steht dort der Name des Shops."
        >
          <Input id="feedBrand" name="feedBrand" defaultValue={initial.feedBrand} maxLength={70} />
        </Field>
      </Card>

      <Card className="space-y-5">
        <h2 className="text-lg font-semibold">Conversions</h2>
        <p className="text-sm text-muted">
          Misst Bestellungen als <span className={code}>order_created</span>: im Browser über den
          Pixel und serverseitig über die Conversions API – mit derselben ID, damit OpenAI jede
          Bestellung nur einmal zählt.
        </p>
        {initial.validateOnly ? (
          <Alert tone="info">
            <strong>Testmodus aktiv:</strong> Server-Events werden nur geprüft, nicht gezählt. Nach
            erfolgreichem Test ausschalten.
          </Alert>
        ) : null}

        <Section title="Allgemein">
          <Check name="conversionsEnabled" defaultChecked={initial.conversionsEnabled}>
            Tracking einschalten
          </Check>
          <Field
            label="Pixel-ID"
            htmlFor="pixelId"
            error={err.pixelId}
            hint="ChatGPT Ads Manager → Conversions."
          >
            <Input
              id="pixelId"
              name="pixelId"
              defaultValue={initial.pixelId}
              autoComplete="off"
              spellCheck={false}
              className="font-mono"
            />
          </Field>
        </Section>

        <Section title="Pixel (Browser)">
          <Check name="pixelOrder" defaultChecked={initial.pixelOrder}>
            <span className={code}>oaiq(&quot;measure&quot;, &quot;order_created&quot;)</span> auf
            der Bestellbestätigung auslösen
          </Check>
          <p className="text-sm text-muted">
            Den Pixel-Basiscode bindet wawisys selbst ein – erst nach Einwilligung über den
            Cookie-Banner. Pro Bestellung wird nur einmal ausgelöst.
          </p>
        </Section>

        <Section title="Conversions API (Server)">
          <Check name="serverEnabled" defaultChecked={initial.serverEnabled}>
            Bestellungen serverseitig senden
          </Check>
          <Field
            label="API-Schlüssel"
            htmlFor="apiKey"
            error={err.apiKey}
            hint="Leer lassen, um den gespeicherten Schlüssel zu behalten. Er liegt verschlüsselt."
          >
            <Input
              id="apiKey"
              name="apiKey"
              type="password"
              autoComplete="off"
              spellCheck={false}
              placeholder={initial.hasApiKey ? "•••••••• (gespeichert)" : ""}
              className="font-mono"
            />
          </Field>
          {initial.hasApiKey ? (
            <Check name="deleteApiKey" defaultChecked={false}>
              Gespeicherten Schlüssel löschen
            </Check>
          ) : null}
          <div className="space-y-1">
            <p className="text-sm font-medium">Senden bei Status</p>
            <div className="flex flex-wrap gap-x-6">
              {STATUS.map((s) => (
                <Check
                  key={s.value}
                  name="sendOn"
                  value={s.value}
                  defaultChecked={initial.sendOn.includes(s.value)}
                >
                  {s.label}
                </Check>
              ))}
            </div>
            <p className={err.sendOn ? "text-sm text-danger" : "text-sm text-muted"}>
              {err.sendOn ??
                "Es wird pro Bestellung nur einmal gesendet – beim ersten passenden Status."}
            </p>
          </div>
          <Check name="validateOnly" defaultChecked={initial.validateOnly}>
            Testmodus (<span className={code}>validate_only</span>) – Events nur prüfen, nicht
            zählen
          </Check>
        </Section>

        <Section title="Einwilligung">
          <Check name="consentRequired" defaultChecked={initial.consentRequired}>
            Server-Event nur senden, wenn beim Checkout eingewilligt wurde
          </Check>
          <div className="text-sm text-muted">{bannerNote}</div>
          <Field
            label="Kategorie"
            htmlFor="consentCategory"
            error={err.consentCategory}
            hint={
              <>
                Schlüssel der Kategorie im Cookie-Banner (Standard:{" "}
                <span className={code}>marketing</span>). Gilt auch für den Pixel.
              </>
            }
          >
            <Input
              id="consentCategory"
              name="consentCategory"
              defaultValue={initial.consentCategory}
              className="font-mono"
            />
          </Field>
        </Section>
      </Card>

      <Button type="submit" disabled={pending} className="w-full sm:w-auto">
        {pending ? "Wird gespeichert …" : "Einstellungen speichern"}
      </Button>
    </form>
  );
}
