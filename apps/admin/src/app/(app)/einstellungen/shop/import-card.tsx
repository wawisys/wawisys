"use client";

import { useActionState } from "react";
import { Alert, Button, Card, Field } from "@wawisys/ui";
import type { FormState } from "../../../(auth)/actions";
import { importTokensAction } from "./actions";

/** Entwurf aus Figma oder Claude übernehmen (Sprint G5) – nur in den Tarifen Shop und Team */
export function ImportCard() {
  const [state, action, pending] = useActionState<FormState, FormData>(importTokensAction, {});
  return (
    <Card className="space-y-3">
      <div>
        <h2 className="font-medium">Entwurf aus Figma oder Claude übernehmen</h2>
        <p className="text-sm text-muted">
          Am einfachsten in claude.ai mit dem Figma- und dem wawisys-Connector: „Übernimm das Design
          aus dieser Figma-Datei in meinen Shop.“ Ohne Claude: Design-Tokens als JSON hochladen
          (W3C-Format, z. B. Export aus Tokens Studio). Beides landet im Entwurf, mit Bericht, was
          übernommen wurde.
        </p>
      </div>
      <form action={action} className="space-y-3">
        <Field label="Token-Datei (JSON, höchstens 512 KB)" htmlFor="tokens">
          <input
            id="tokens"
            name="tokens"
            type="file"
            accept=".json,application/json"
            className="block min-h-11 w-full text-sm"
          />
        </Field>
        {state.error ? <Alert tone="danger">{state.error}</Alert> : null}
        {state.notice ? <Alert tone="success">{state.notice}</Alert> : null}
        <Button type="submit" variant="secondary" disabled={pending}>
          {pending ? "Übernimmt …" : "In den Entwurf übernehmen"}
        </Button>
      </form>
    </Card>
  );
}
