"use client";

import { useActionState } from "react";
import { Alert, Button, Card, Textarea } from "@wawisys/ui";
import { insertPrivacyAction, type ConsentFormState } from "./actions";

/*
 * Baustein „Cookies und Dienste“ für die Datenschutzerklärung (K2) – aus den gespeicherten
 * Einstellungen. Übernehmen ersetzt einen schon übernommenen Abschnitt; der übrige Text bleibt.
 */
export function PrivacyCard({ text }: { text: string }) {
  const [state, action, pending] = useActionState<ConsentFormState, FormData>(
    insertPrivacyAction,
    {},
  );
  return (
    <Card className="space-y-3">
      <div>
        <h2 className="font-medium">Für deine Datenschutzerklärung</h2>
        <p className="text-sm text-muted">
          Vorschlag aus deinen gespeicherten Einstellungen: alle Dienste mit Anbieter, Zweck,
          Cookies, Speicherdauer und Drittland. Den Text deiner Datenschutzerklärung verantwortest
          du selbst – lies ihn gegen und lass ihn im Zweifel prüfen.
        </p>
      </div>
      <Textarea
        aria-label="Abschnitt für die Datenschutzerklärung"
        readOnly
        rows={10}
        value={text}
        className="font-mono text-xs"
      />
      {state.error ? <Alert tone="danger">{state.error}</Alert> : null}
      {state.notice ? <Alert tone="success">{state.notice}</Alert> : null}
      <form action={action}>
        <Button type="submit" variant="secondary" disabled={pending}>
          {pending ? "Übernimmt …" : "In die Datenschutzerklärung übernehmen"}
        </Button>
      </form>
    </Card>
  );
}
