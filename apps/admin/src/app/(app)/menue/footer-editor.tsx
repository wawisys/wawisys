"use client";

import { useActionState, useState } from "react";
import Link from "next/link";
import {
  copyrightLine,
  FRAME_LIMITS,
  SOCIAL_NETWORKS,
  type ShopFooter,
  type SocialNetwork,
} from "@wawisys/db/frame";
import { Card, Field, Input, Textarea } from "@wawisys/ui";
import type { MenuState } from "./actions";
import { saveFooterAction } from "./frame-actions";
import { SaveBar, Toggle } from "./topbar-editor";

/** Aufbau der Fußzeile (Q8): Text, Kontakt, Überschriften, soziale Netzwerke, Copyright */
export function FooterEditor({ initial, shopName }: { initial: ShopFooter; shopName: string }) {
  const [footer, setFooter] = useState(initial);
  const [dirty, setDirty] = useState(false);
  const [state, save, saving] = useActionState<MenuState, FormData>(async (prev, form) => {
    const result = await saveFooterAction(prev, form);
    if (!result.error) setDirty(false);
    return result;
  }, {});
  const change = (patch: Partial<ShopFooter>) => {
    setFooter((f) => ({ ...f, ...patch }));
    setDirty(true);
  };

  return (
    <form action={save} className="space-y-4">
      <input type="hidden" name="daten" value={JSON.stringify(footer)} />
      <Card className="space-y-4">
        <h2 className="font-medium">Shop und Kontakt</h2>
        <Field
          label="Text unter dem Namen"
          htmlFor="footer-text"
          hint="Ein bis zwei Sätze über den Shop"
        >
          <Textarea
            id="footer-text"
            rows={3}
            value={footer.text}
            maxLength={FRAME_LIMITS.footerText}
            onChange={(e) => change({ text: e.target.value })}
          />
        </Field>
        <Toggle
          label="Firma und Adresse zeigen"
          checked={footer.showAddress}
          onChange={(showAddress) => change({ showAddress })}
        />
        <Toggle
          label="E-Mail-Adresse zeigen"
          checked={footer.showEmail}
          onChange={(showEmail) => change({ showEmail })}
        />
      </Card>
      <Card className="space-y-4">
        <h2 className="font-medium">Linkspalten</h2>
        <p className="text-sm text-muted">
          Die Links selbst stellst du oben unter „Fußzeile 1“ und „Fußzeile 2“ zusammen. Farbe und
          Schrift kommen aus{" "}
          <Link
            href="/einstellungen/shop"
            className="inline-flex min-h-11 items-center font-medium text-brand underline"
          >
            Shop gestalten
          </Link>
          .
        </p>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Überschrift Fußzeile 1" htmlFor="footer-title1">
            <Input
              id="footer-title1"
              value={footer.title1}
              maxLength={FRAME_LIMITS.footerTitle}
              onChange={(e) => change({ title1: e.target.value })}
            />
          </Field>
          <Field label="Überschrift Fußzeile 2" htmlFor="footer-title2">
            <Input
              id="footer-title2"
              value={footer.title2}
              maxLength={FRAME_LIMITS.footerTitle}
              onChange={(e) => change({ title2: e.target.value })}
            />
          </Field>
        </div>
      </Card>
      <Card className="space-y-4">
        <h2 className="font-medium">Soziale Netzwerke</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          {(Object.keys(SOCIAL_NETWORKS) as SocialNetwork[]).map((n) => (
            <Field key={n} label={SOCIAL_NETWORKS[n]} htmlFor={`social-${n}`}>
              <Input
                id={`social-${n}`}
                inputMode="url"
                placeholder="https://"
                value={footer.social[n] ?? ""}
                maxLength={FRAME_LIMITS.href}
                onChange={(e) => change({ social: { ...footer.social, [n]: e.target.value } })}
              />
            </Field>
          ))}
        </div>
      </Card>
      <Card>
        <Field
          label="Copyright-Zeile"
          htmlFor="footer-copyright"
          hint={`{jahr} und {shop} werden ersetzt: ${copyrightLine(footer.copyright, shopName, new Date().getFullYear())}`}
        >
          <Input
            id="footer-copyright"
            value={footer.copyright}
            maxLength={FRAME_LIMITS.copyright}
            onChange={(e) => change({ copyright: e.target.value })}
          />
        </Field>
      </Card>
      <SaveBar state={state} dirty={dirty} saving={saving} label="Fußzeile speichern" />
    </form>
  );
}
