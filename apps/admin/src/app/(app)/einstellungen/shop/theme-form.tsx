"use client";

import { useActionState, useState } from "react";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import {
  FONT_PAIRS,
  HOME_LAYOUTS,
  PRODUCT_LAYOUTS,
  RADII,
  REVIEW_BADGES,
  readableOn,
  SPACINGS,
  themeProblems,
  type ShopTheme,
} from "@wawisys/db/theme";
import { Alert, Button, buttonClass, Card, Field } from "@wawisys/ui";
import type { FormState } from "../../../(auth)/actions";
import { saveDraftAction } from "./actions";
import { AdvancedFields } from "./advanced-fields";
import { OptionGroup } from "./option-group";

/** Shop gestalten: alle Felder des Designs, gespeichert wird immer in den Entwurf */
export function ThemeForm({
  theme,
  stamp,
  designAllowed,
  planHint,
}: {
  theme: ShopTheme;
  /** Stand des Entwurfs beim Laden (leer = keiner), siehe saveDraftAction */
  stamp: string;
  /** Erweiterte Gestaltung (Theme v3) – nur in den Tarifen Shop und Team */
  designAllowed: boolean;
  /** Hinweis für Start, wenn die erweiterte Gestaltung fehlt */
  planHint: React.ReactNode;
}) {
  const [state, action, pending] = useActionState<FormState, FormData>(saveDraftAction, {});
  const v = (name: string, fallback: string) => state.values?.[name] ?? fallback;
  const [brand, setBrand] = useState(v("brandColor", theme.brandColor));
  const [surface, setSurface] = useState(v("surfaceColor", theme.surfaceColor));
  const errors = state.fieldErrors ?? {};
  // Dieselbe Prüfung wie auf dem Server – hier nur als frühe Warnung
  const problems = themeProblems({ brandColor: brand, surfaceColor: surface });

  return (
    <form action={action} className="space-y-6">
      <input type="hidden" name="draftStamp" value={stamp} />
      {state.error ? <Alert tone="danger">{state.error}</Alert> : null}
      {state.notice ? <Alert tone="success">{state.notice}</Alert> : null}

      <Card className="space-y-4">
        <h2 className="font-medium">Farben</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          {(
            [
              ["brandColor", "Hauptfarbe (Knöpfe, Preise, Links)", brand, setBrand],
              ["surfaceColor", "Flächenfarbe (Banner, Vorteile-Leiste)", surface, setSurface],
            ] as const
          ).map(([name, label, value, set]) => (
            <Field key={name} label={label} htmlFor={name} error={errors[name]}>
              <div className="flex items-center gap-3">
                <input
                  type="color"
                  id={name}
                  name={name}
                  value={value}
                  onChange={(e) => set(e.target.value)}
                  className="h-11 w-16 cursor-pointer rounded-control border border-border bg-surface"
                />
                <span className="font-mono text-sm">{value}</span>
              </div>
            </Field>
          ))}
        </div>
        {problems.map((p) => (
          <Alert key={p.message} tone="danger">
            {p.message}
          </Alert>
        ))}
        {/* Vorschau der Wirkung */}
        <div
          className="flex flex-wrap items-center gap-3 rounded-control p-4"
          style={{ background: surface, color: readableOn(surface) }}
        >
          <span className="text-sm">So wirkt es:</span>
          <span
            className="rounded-full px-4 py-2 text-sm font-medium"
            style={{ background: brand, color: readableOn(brand) }}
          >
            In den Warenkorb
          </span>
        </div>
      </Card>

      <Card className="space-y-5">
        <h2 className="font-medium">Aufbau</h2>
        <OptionGroup
          name="homeLayout"
          legend="Startseite"
          value={v("homeLayout", theme.homeLayout)}
          options={Object.entries(HOME_LAYOUTS).map(([value, l]) => ({
            value,
            label: l.label,
            detail: l.description,
          }))}
        />
        <OptionGroup
          name="productLayout"
          legend="Produktseite"
          columns="sm:grid-cols-2"
          value={v("productLayout", theme.productLayout)}
          options={Object.entries(PRODUCT_LAYOUTS).map(([value, l]) => ({
            value,
            label: l.label,
            detail: l.description,
          }))}
        />
        {/* Schwebendes Bewertungs-Siegel (R5) */}
        <OptionGroup
          name="reviewBadge"
          legend="Bewertungs-Siegel"
          columns="sm:grid-cols-3"
          value={v("reviewBadge", theme.reviewBadge)}
          options={Object.entries(REVIEW_BADGES).map(([value, l]) => ({
            value,
            label: l.label,
            detail: l.description,
          }))}
        />
        <p className="-mt-3 text-sm text-muted">
          Das Siegel zeigt den Durchschnitt aller Bewertungen auf jeder Seite und erscheint erst,
          wenn Bewertungen eingeschaltet sind und es mindestens eine gibt.
        </p>
        {/* Abschnitte, Texte und Bilder der Seiten: im Seiten-Editor (Phase W) */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-control border border-border p-4">
          <p className="text-sm">
            Abschnitte, Texte und Bilder der Startseite gestaltest du im Seiten-Editor – mit
            Vorschau.
          </p>
          <Link href="/einstellungen/shop/seiten" className={buttonClass("secondary")}>
            Seiten gestalten
            <ArrowRight aria-hidden className="size-4" />
          </Link>
        </div>
      </Card>

      <Card className="space-y-5">
        <h2 className="font-medium">Schrift und Form</h2>
        <OptionGroup
          name="fontPair"
          legend="Schrift"
          value={v("fontPair", theme.fontPair)}
          options={Object.entries(FONT_PAIRS).map(([value, pair]) => ({
            value,
            label: pair.label,
            detail: pair.body !== pair.heading ? `${pair.heading} + ${pair.body}` : pair.heading,
          }))}
        />
        <div className="grid gap-5 sm:grid-cols-2">
          <OptionGroup
            name="radius"
            legend="Ecken"
            columns="grid-cols-3"
            value={v("radius", theme.radius)}
            options={Object.entries(RADII).map(([value, r]) => ({ value, label: r.label }))}
          />
          <OptionGroup
            name="spacing"
            legend="Abstände"
            columns="grid-cols-3"
            value={v("spacing", theme.spacing)}
            options={Object.entries(SPACINGS).map(([value, s]) => ({ value, label: s.label }))}
          />
        </div>
      </Card>

      {designAllowed ? <AdvancedFields advanced={theme.advanced} errors={errors} /> : planHint}

      <div className="sticky bottom-20 z-10 flex justify-end md:bottom-4">
        <Button type="submit" disabled={pending} className="w-full shadow-sm sm:w-auto">
          {pending ? "Speichert …" : "Als Entwurf speichern"}
        </Button>
      </div>
    </form>
  );
}
