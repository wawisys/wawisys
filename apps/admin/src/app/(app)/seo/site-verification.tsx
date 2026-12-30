"use client";

import { useActionState } from "react";
import { Alert, Button, Card, Field, Input } from "@wawisys/ui";
import { SITE_VERIFICATIONS, type SiteVerification } from "@wawisys/db/seo";
import { saveSiteVerificationAction, type SeoState } from "./actions";

/*
 * Bestätigungs-Tags: Search Console, Meta, Bing und Pinterest prüfen, ob die Domain dem Händler
 * gehört. Code eintragen (oder den ganzen Meta-Tag einfügen) – der Shop schreibt ihn in jede Seite.
 */
const HINTS: Record<string, string> = {
  google: "Search Console → Property hinzufügen → URL-Präfix → HTML-Tag",
  meta: "Meta Business-Einstellungen → Markensicherheit → Domains → Meta-Tag",
  bing: "Bing Webmaster Tools → Website hinzufügen → HTML-Meta-Tag",
  pinterest: "Pinterest-Einstellungen → Konto beanspruchen → Website → HTML-Tag",
};

export function SiteVerificationCard({ codes }: { codes: SiteVerification }) {
  const [state, save, saving] = useActionState<SeoState, FormData>(saveSiteVerificationAction, {});
  return (
    <Card className="space-y-3" data-site-verification>
      <div>
        <h2 className="font-medium">Bestätigungs-Tags</h2>
        <p className="text-sm text-muted">
          Für die Bestätigung der Domain bei Google, Meta, Bing und Pinterest. Code oder ganzen
          Meta-Tag einfügen – der Shop schreibt ihn in jede Seite, auch vor dem Livegang. Danach bei
          der Plattform auf „Bestätigen“ klicken.
        </p>
      </div>
      <form action={save} className="space-y-3">
        {SITE_VERIFICATIONS.map((v) => (
          <Field key={v.key} label={v.label} htmlFor={`verify-${v.key}`} hint={HINTS[v.key]}>
            <Input
              id={`verify-${v.key}`}
              name={v.key}
              defaultValue={codes[v.key] ?? ""}
              placeholder={`<meta name="${v.meta}" content="…">`}
              autoComplete="off"
              spellCheck={false}
            />
          </Field>
        ))}
        <Button type="submit" variant="secondary" disabled={saving}>
          Speichern
        </Button>
      </form>
      {state.error ? <Alert tone="danger">{state.error}</Alert> : null}
      {state.message ? <Alert tone="success">{state.message}</Alert> : null}
    </Card>
  );
}
