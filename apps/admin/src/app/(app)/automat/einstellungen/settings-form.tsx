"use client";

import { startTransition, useActionState } from "react";
import {
  AUTOMATION_MODES,
  MODE_LABELS,
  WEEKDAYS,
  type AutomationMode,
  type MhdWeeklyConfig,
} from "@wawisys/db/automat";
import { Alert, Button, Field, Input } from "@wawisys/ui";
import { saveSettingsAction } from "../actions";

/* Einstellungen des MHD-Wochenangebots (nur Inhaber) */

const SELECT =
  "min-h-11 w-full rounded-control border border-border bg-surface px-3 text-base sm:text-sm";

const MODE_HINTS: Record<AutomationMode, string> = {
  preview: "Alles wird vorbereitet, nichts geht live.",
  approval: "Du bestätigst jeden Vorschlag, am Handy reicht ein Tipp. Ohne Antwort läuft nichts.",
  auto: "Geht nach Zeitplan live. Du kannst jederzeit alles anhalten.",
};

function DayHour({
  prefix,
  label,
  day,
  hour,
}: {
  prefix: "prepare" | "live" | "mail";
  label: string;
  day: number;
  hour: number;
}) {
  return (
    <div className="grid grid-cols-2 gap-3">
      <Field label={`${label}: Tag`} htmlFor={`${prefix}Day`}>
        <select id={`${prefix}Day`} name={`${prefix}Day`} defaultValue={day} className={SELECT}>
          {WEEKDAYS.map((name, i) => (
            <option key={name} value={i + 1}>
              {name}
            </option>
          ))}
        </select>
      </Field>
      <Field label={`${label}: Uhrzeit`} htmlFor={`${prefix}Hour`}>
        <select id={`${prefix}Hour`} name={`${prefix}Hour`} defaultValue={hour} className={SELECT}>
          {Array.from({ length: 24 }, (_, h) => (
            <option key={h} value={h}>
              {h} Uhr
            </option>
          ))}
        </select>
      </Field>
    </div>
  );
}

export function SettingsForm({
  enabled,
  mode,
  config,
}: {
  enabled: boolean;
  mode: AutomationMode;
  config: MhdWeeklyConfig;
}) {
  const [state, action, pending] = useActionState(saveSettingsAction, {});
  return (
    <form
      className="space-y-5"
      // Ohne Rücksetzen nach dem Absenden: bei einem Fehler bleibt die Eingabe stehen
      onSubmit={(e) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        startTransition(() => action(data));
      }}
    >
      {state.error ? <Alert tone="danger">{state.error}</Alert> : null}
      {state.saved ? <Alert tone="success">{state.saved}</Alert> : null}
      <label className="flex min-h-11 items-center gap-3 text-sm">
        <input
          type="checkbox"
          name="enabled"
          defaultChecked={enabled}
          className="size-5 accent-brand"
        />
        MHD-Wochenangebot einschalten
      </label>
      <fieldset className="space-y-2">
        <legend className="mb-2 text-sm font-medium">Modus</legend>
        {AUTOMATION_MODES.map((m) => (
          <label
            key={m}
            className="flex min-h-12 cursor-pointer items-start gap-3 rounded-control border border-border px-4 py-3 text-sm"
          >
            <input
              type="radio"
              name="mode"
              value={m}
              defaultChecked={mode === m}
              className="mt-0.5 size-5 accent-brand"
            />
            <span>
              <span className="font-medium">{MODE_LABELS[m]}</span>
              <span className="block text-muted">{MODE_HINTS[m]}</span>
            </span>
          </label>
        ))}
      </fieldset>
      <DayHour
        prefix="prepare"
        label="Vorbereiten"
        day={config.prepareDay}
        hour={config.prepareHour}
      />
      <DayHour prefix="live" label="Live gehen" day={config.liveDay} hour={config.liveHour} />
      <fieldset className="space-y-3 rounded-control border border-border p-4">
        <legend className="px-1 text-sm font-medium">Angebotsmail</legend>
        <label className="flex min-h-11 items-center gap-3 text-sm">
          <input
            type="checkbox"
            name="autoMail"
            defaultChecked={config.autoMail}
            className="size-5 accent-brand"
          />
          Automatisch senden, wenn die Prüfung der Shopseite bestanden ist
        </label>
        <DayHour prefix="mail" label="Angebotsmail" day={config.mailDay} hour={config.mailHour} />
        <p className="text-sm text-muted">
          Braucht einen geprüften eigenen Mailserver (Einstellungen → E-Mail-Versand). Ohne ihn oder
          ohne Haken geht keine Mail automatisch raus.
        </p>
      </fieldset>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Mindestmenge der Charge (Stück)" htmlFor="minQuantity">
          <Input
            id="minQuantity"
            name="minQuantity"
            inputMode="numeric"
            defaultValue={config.minQuantity}
          />
        </Field>
        <Field
          label="Ende: Tage vor dem MHD"
          htmlFor="endDays"
          hint="Danach verkauft der Shop die Charge nicht mehr im Angebot."
        >
          <Input id="endDays" name="endDays" inputMode="numeric" defaultValue={config.endDays} />
        </Field>
        <Field label="Restlaufzeit beim Start ab (Tage)" htmlFor="minDays">
          <Input id="minDays" name="minDays" inputMode="numeric" defaultValue={config.minDays} />
        </Field>
        <Field label="Restlaufzeit beim Start bis (Tage)" htmlFor="maxDays">
          <Input id="maxDays" name="maxDays" inputMode="numeric" defaultValue={config.maxDays} />
        </Field>
      </div>
      <fieldset className="space-y-3 rounded-control border border-border p-4" data-restposten="">
        <legend className="px-1 text-sm font-medium">Restposten</legend>
        <p className="text-sm text-muted">
          Jede Woche läuft neben dem MHD-Angebot ein Restposten: zuerst Artikel mit dem Haken
          „Restbestand für KI Automat“, sonst ein Ladenhüter mit dem meisten gebundenen Geld. Der
          Preis sinkt dauerhaft, gerechnet vom niedrigsten Preis der letzten 30 Tage.
        </p>
        <label className="flex min-h-11 items-center gap-3 text-sm">
          <input
            type="checkbox"
            name="remnantAuto"
            defaultChecked={config.remnantAuto}
            className="size-5 accent-brand"
          />
          Ladenhüter selbst finden
        </label>
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Ohne Verkauf seit (Tagen)" htmlFor="remnantDays">
            <Input
              id="remnantDays"
              name="remnantDays"
              inputMode="numeric"
              defaultValue={config.remnantDays}
            />
          </Field>
          <Field label="Oder Bestand reicht länger als (Monate)" htmlFor="remnantMonths">
            <Input
              id="remnantMonths"
              name="remnantMonths"
              inputMode="numeric"
              defaultValue={config.remnantMonths}
            />
          </Field>
          <Field
            label="Rabatt für Ladenhüter (%)"
            htmlFor="remnantPercent"
            hint="Bei Artikeln mit Haken gilt der Rabatt am Artikel."
          >
            <Input
              id="remnantPercent"
              name="remnantPercent"
              inputMode="numeric"
              defaultValue={config.remnantPercent}
            />
          </Field>
        </div>
        <p className="text-sm text-muted">
          Artikel mit „Nie als Restposten“ schlägt der Automat nicht vor. Was er gerade finden
          würde, steht im Reiter „Restposten“.
        </p>
      </fieldset>
      <p className="text-sm text-muted">
        Rabatt in Stufen wie beim Angebot je Charge:{" "}
        {config.steps
          .map((s) =>
            s.daysLeft === null
              ? `${s.percent} % ab Start`
              : `${s.percent} % ab ${s.daysLeft} Tagen`,
          )
          .join(", ")}{" "}
        vor dem MHD.
      </p>
      <Button type="submit" disabled={pending}>
        {pending ? "Speichert …" : "Speichern"}
      </Button>
    </form>
  );
}
