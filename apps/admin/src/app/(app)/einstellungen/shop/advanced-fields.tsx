"use client";

import { useState } from "react";
import {
  ADVANCED_COLORS,
  BUTTON_STYLES,
  CARD_SHADOWS,
  CUSTOM_FONT,
  FONTS,
  HEADING_WEIGHTS,
  HERO_HEIGHTS,
  HERO_OVERLAY_MAX,
  SPACING_SCALE,
  TEMPLATE_COLORS,
  TILE_ASPECTS,
  TRACKINGS,
  TYPE_SCALES,
  type AdvancedColor,
  type AdvancedTheme,
} from "@wawisys/db/theme";
import { CSS_ANCHORS, CUSTOM_CSS_MAX } from "@wawisys/db/theme-css";
import { Card, Field } from "@wawisys/ui";
import { OptionGroup } from "./option-group";

/*
 * Erweiterte Gestaltung (Theme v3, Sprint G4) – nur in den Tarifen Shop und Team. Felder heißen
 * „adv.…“ und werden in actions.ts (advancedInput) gelesen; „adv=1“ sagt, dass der Bereich da war.
 * Offene Farben, Abdunklung und Abstände: Häkchen aus = Standard des Templates.
 */

const select =
  "min-h-11 w-full rounded-control border border-border bg-surface px-3 text-sm focus:outline-2 focus:outline-focus";

function Check({
  name,
  label,
  defaultChecked,
}: {
  name: string;
  label: string;
  defaultChecked: boolean;
}) {
  return (
    <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm">
      <input
        type="checkbox"
        name={name}
        defaultChecked={defaultChecked}
        className="size-4 accent-brand"
      />
      {label}
    </label>
  );
}

function ColorField({
  name,
  label,
  value,
  error,
}: {
  name: AdvancedColor;
  label: string;
  value: string | null;
  error?: string;
}) {
  const [on, setOn] = useState(value !== null);
  const [color, setColor] = useState(value ?? TEMPLATE_COLORS[name]);
  const id = `adv-colors-${name}`;
  return (
    <Field label={label} htmlFor={id} error={error}>
      <div className="flex items-center gap-3">
        {/* Klickfläche 44 px (Touch-Ziel), das Häkchen selbst bleibt klein */}
        <label className="-ml-3 flex size-11 shrink-0 cursor-pointer items-center justify-center">
          <input
            type="checkbox"
            name={`adv.colors.${name}.on`}
            checked={on}
            onChange={(e) => setOn(e.target.checked)}
            aria-label={`${label}: eigene Farbe`}
            className="size-4 accent-brand"
          />
        </label>
        <input
          type="color"
          id={id}
          name={`adv.colors.${name}`}
          value={color}
          disabled={!on}
          onChange={(e) => setColor(e.target.value)}
          className="h-11 w-16 cursor-pointer rounded-control border border-border bg-surface disabled:opacity-40"
        />
        <span className="font-mono text-sm text-muted">{on ? color : "Standard"}</span>
      </div>
    </Field>
  );
}

function RangeField({
  name,
  label,
  value,
  min,
  max,
  step,
  offLabel,
  format,
}: {
  name: string;
  label: string;
  value: number | null;
  min: number;
  max: number;
  step: number;
  offLabel: string;
  format: (n: number) => string;
}) {
  const [on, setOn] = useState(value !== null);
  const [current, setCurrent] = useState(value ?? (min + max) / 2);
  return (
    <fieldset className="space-y-2">
      <legend className="text-sm font-medium">{label}</legend>
      <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm">
        <input
          type="checkbox"
          name={`adv.${name}.on`}
          checked={on}
          onChange={(e) => setOn(e.target.checked)}
          className="size-4 accent-brand"
        />
        {on ? `Eigener Wert: ${format(current)}` : offLabel}
      </label>
      <input
        type="range"
        name={`adv.${name}`}
        min={min}
        max={max}
        step={step}
        value={current}
        disabled={!on}
        onChange={(e) => setCurrent(Number(e.target.value))}
        aria-label={label}
        className="h-11 w-full accent-brand disabled:opacity-40"
      />
    </fieldset>
  );
}

export function AdvancedFields({
  advanced,
  errors,
}: {
  advanced: AdvancedTheme;
  errors: Record<string, string>;
}) {
  const fontOptions = (Object.keys(FONTS) as (keyof typeof FONTS)[]).map((name) => (
    <option key={name} value={name}>
      {name} ({FONTS[name].kind})
    </option>
  ));
  const custom = advanced.customFont;
  return (
    <>
      <input type="hidden" name="adv" value="1" />

      <Card className="space-y-4">
        <div>
          <h2 className="font-medium">Farben im Detail</h2>
          <p className="text-sm text-muted">
            Ohne Häkchen gilt die Standardfarbe. Jede Kombination wird auf Lesbarkeit geprüft
            (Kontrast mindestens 4,5 : 1).
          </p>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          {(Object.keys(ADVANCED_COLORS) as AdvancedColor[]).map((key) => (
            <ColorField
              key={key}
              name={key}
              label={ADVANCED_COLORS[key]}
              value={advanced.colors[key]}
              error={errors[`adv.colors.${key}`]}
            />
          ))}
        </div>
      </Card>

      <Card className="space-y-5">
        <h2 className="font-medium">Schrift im Detail</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          {(
            [
              ["headingFont", "Überschriften", advanced.headingFont],
              ["bodyFont", "Text", advanced.bodyFont],
            ] as const
          ).map(([name, label, value]) => (
            <Field key={name} label={label} htmlFor={`adv-${name}`} error={errors[`adv.${name}`]}>
              <select
                id={`adv-${name}`}
                name={`adv.${name}`}
                defaultValue={value ?? ""}
                className={select}
              >
                <option value="">Aus dem Schriftpaar</option>
                {custom ? <option value={CUSTOM_FONT}>Eigene: {custom.name}</option> : null}
                {fontOptions}
              </select>
            </Field>
          ))}
        </div>
        <div className="space-y-2 rounded-control border border-border p-4">
          <Field
            label={
              custom
                ? `Eigene Schrift ersetzen (jetzt: ${custom.name})`
                : "Eigene Schrift hochladen"
            }
            htmlFor="customFont"
            hint="WOFF2, höchstens 1 MB. Danach oben als Überschrift oder Text wählen."
            error={errors.customFont}
          >
            <input
              id="customFont"
              name="customFont"
              type="file"
              accept=".woff2,font/woff2"
              className="block min-h-11 w-full text-sm"
            />
          </Field>
          <Check
            name="fontLicense"
            label="Ich darf diese Schrift im Web einsetzen (Lizenz)."
            defaultChecked={false}
          />
          {errors.fontLicense ? <p className="text-sm text-danger">{errors.fontLicense}</p> : null}
        </div>
        <div className="grid gap-5 sm:grid-cols-3">
          <OptionGroup
            name="adv.typeScale"
            legend="Schriftgröße"
            columns="grid-cols-3 sm:grid-cols-1"
            value={advanced.typeScale}
            options={Object.entries(TYPE_SCALES).map(([value, o]) => ({ value, label: o.label }))}
          />
          <OptionGroup
            name="adv.headingWeight"
            legend="Überschriften: Stärke"
            columns="grid-cols-2 sm:grid-cols-1"
            value={advanced.headingWeight}
            options={Object.entries(HEADING_WEIGHTS).map(([value, o]) => ({
              value,
              label: o.label,
            }))}
          />
          <OptionGroup
            name="adv.headingTracking"
            legend="Überschriften: Laufweite"
            columns="grid-cols-3 sm:grid-cols-1"
            value={advanced.headingTracking}
            options={Object.entries(TRACKINGS).map(([value, o]) => ({ value, label: o.label }))}
          />
        </div>
        <Check
          name="adv.headingUppercase"
          label="Überschriften in Großbuchstaben"
          defaultChecked={advanced.headingUppercase}
        />
      </Card>

      <Card className="space-y-5">
        <h2 className="font-medium">Knöpfe, Karten und Bilder</h2>
        <OptionGroup
          name="adv.button.style"
          legend="Knöpfe"
          value={advanced.button.style}
          options={Object.entries(BUTTON_STYLES).map(([value, o]) => ({ value, label: o.label }))}
        />
        <div className="flex flex-wrap gap-x-6">
          <Check
            name="adv.button.shadow"
            label="Knöpfe mit Schatten"
            defaultChecked={advanced.button.shadow}
          />
          <Check
            name="adv.button.uppercase"
            label="Knopftext in Großbuchstaben"
            defaultChecked={advanced.button.uppercase}
          />
        </div>
        <div className="grid gap-5 sm:grid-cols-2">
          <OptionGroup
            name="adv.card.shadow"
            legend="Karten: Schatten"
            columns="grid-cols-3 sm:grid-cols-1"
            value={advanced.card.shadow}
            options={Object.entries(CARD_SHADOWS).map(([value, o]) => ({ value, label: o.label }))}
          />
          <OptionGroup
            name="adv.tileAspect"
            legend="Artikelbilder in Listen"
            columns="grid-cols-3 sm:grid-cols-1"
            value={advanced.tileAspect}
            options={Object.entries(TILE_ASPECTS).map(([value, o]) => ({ value, label: o.label }))}
          />
        </div>
        <Check
          name="adv.card.border"
          label="Karten mit Rahmen"
          defaultChecked={advanced.card.border}
        />
      </Card>

      <Card className="space-y-5">
        <h2 className="font-medium">Kopfzeile und Banner</h2>
        <div className="grid gap-5 sm:grid-cols-2">
          <OptionGroup
            name="adv.header.logo"
            legend="Logo (am Rechner)"
            columns="grid-cols-2"
            value={advanced.header.logo}
            options={[
              { value: "links", label: "Links" },
              { value: "mitte", label: "Mittig" },
            ]}
          />
          <OptionGroup
            name="adv.hero.align"
            legend="Bannertext"
            columns="grid-cols-2"
            value={advanced.hero.align}
            options={[
              { value: "links", label: "Links" },
              { value: "mitte", label: "Mittig" },
            ]}
          />
        </div>
        <Check
          name="adv.header.transparent"
          label="Kopfzeile auf der Startseite durchsichtig über dem Bannerbild"
          defaultChecked={advanced.header.transparent}
        />
        <OptionGroup
          name="adv.hero.height"
          legend="Höhe des Banners mit Bild"
          value={advanced.hero.height}
          options={Object.entries(HERO_HEIGHTS).map(([value, o]) => ({ value, label: o.label }))}
        />
        <div className="grid gap-5 sm:grid-cols-2">
          <RangeField
            name="hero.overlay"
            label="Abdunklung des Bannerbilds"
            value={advanced.hero.overlay}
            min={0}
            max={HERO_OVERLAY_MAX}
            step={5}
            offLabel="Standard: Verlauf von unten"
            format={(n) => `${n} %`}
          />
          <RangeField
            name="spacingScale"
            label="Abstände stufenlos"
            value={advanced.spacingScale}
            min={SPACING_SCALE.min}
            max={SPACING_SCALE.max}
            step={0.05}
            offLabel="Standard: Stufe aus „Abstände“"
            format={(n) => `${Math.round(n * 100)} %`}
          />
        </div>
      </Card>

      <Card className="space-y-3">
        <div>
          <h2 className="font-medium">Zusatz-CSS (für Profis)</h2>
          <p className="text-sm text-muted">
            Für den letzten Schliff. Erlaubt sind Regeln auf die Ankerpunkte unten – Farben, Rahmen,
            Schatten, Schrift und Abstände. Ausblenden, Verschieben, Bilder von außen und alles an
            Preisen, Rechtstexten, Warenkorb und Kasse geht bewusst nicht; Kasse und Bestellseiten
            zeigen immer den Standard. Nach Updates des Shops kann eine Anpassung nötig sein.
          </p>
        </div>
        <Field
          label={`CSS (höchstens ${CUSTOM_CSS_MAX / 1000} KB)`}
          htmlFor="adv-customCss"
          error={errors["adv.customCss"]}
        >
          <textarea
            id="adv-customCss"
            name="adv.customCss"
            defaultValue={advanced.customCss.replace(/}/g, "}\n")}
            rows={8}
            spellCheck={false}
            placeholder={'[data-wws="banner-titel"] { letter-spacing: 0.08em; }'}
            className="w-full rounded-control border border-border bg-surface p-3 font-mono text-sm focus:outline-2 focus:outline-focus"
          />
        </Field>
        <details>
          <summary className="inline-flex min-h-11 cursor-pointer items-center text-sm font-medium text-brand-text">
            Ankerpunkte anzeigen ({Object.keys(CSS_ANCHORS).length})
          </summary>
          <ul className="grid gap-1 text-sm sm:grid-cols-2">
            {Object.entries(CSS_ANCHORS).map(([anchor, label]) => (
              <li key={anchor}>
                <code className="font-mono text-xs">[data-wws=&quot;{anchor}&quot;]</code>{" "}
                <span className="text-muted">{label}</span>
              </li>
            ))}
          </ul>
        </details>
      </Card>
    </>
  );
}
