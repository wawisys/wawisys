"use client";

import { useActionState, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import type { ConsentConfig, ConsentService } from "@wawisys/consent";
import { Alert, Button, Card, Field, Input, Textarea } from "@wawisys/ui";
import { saveConsentAction, type ConsentFormState } from "./actions";
import { PreviewPanel } from "./preview-panel";

/*
 * Einstellungen des Cookie-Banners. Bearbeitet wird die ganze Konfiguration im Zustand; sie geht
 * als JSON ans Formular und wird auf dem Server mit dem Schema aus @wawisys/consent geprüft.
 * Gezeigt werden die Felder, die Händler wirklich brauchen – der Rest behält seinen Standard.
 */

const EMPTY_SERVICE: ConsentService = {
  name: "",
  provider: "",
  purpose: "",
  cookies: "",
  duration: "",
  privacyUrl: "",
  country: "",
};

const COLORS = [
  ["bg", "Hintergrund"],
  ["text", "Schrift"],
  ["primaryBg", "Knöpfe"],
  ["primaryText", "Schrift auf Knöpfen"],
  ["accent", "Akzent (Schalter, Markierung)"],
] as const;

export function ConsentForm({
  initial,
  brandColor,
  shopName,
}: {
  initial: ConsentConfig;
  /** Hauptfarbe des Shop-Designs – zum Übernehmen */
  brandColor: string;
  /** Für die Vorschau (Text statt Logo) */
  shopName: string;
}) {
  const [state, action, pending] = useActionState<ConsentFormState, FormData>(
    saveConsentAction,
    {},
  );
  const [config, setConfig] = useState(initial);
  const errors = state.fieldErrors ?? {};

  const set = <K extends keyof ConsentConfig>(key: K, value: ConsentConfig[K]) =>
    setConfig((c) => ({ ...c, [key]: value }));
  const texts = (patch: Partial<ConsentConfig["texts"]>) =>
    set("texts", { ...config.texts, ...patch });
  const integrations = (patch: Partial<ConsentConfig["integrations"]>) =>
    set("integrations", { ...config.integrations, ...patch });
  const design = (patch: Partial<ConsentConfig["design"]>) =>
    set("design", { ...config.design, ...patch });
  const colors = (patch: Partial<ConsentConfig["design"]["colors"]>) =>
    design({ colors: { ...config.design.colors, ...patch } });
  const category = (index: number, patch: Partial<ConsentConfig["categories"][number]>) =>
    set(
      "categories",
      config.categories.map((c, i) => (i === index ? { ...c, ...patch } : c)),
    );
  const service = (ci: number, si: number, patch: Partial<ConsentService>) =>
    category(ci, {
      services: config.categories[ci]!.services.map((s, i) => (i === si ? { ...s, ...patch } : s)),
    });

  const optional = config.categories.filter((c) => !c.required);

  return (
    <form action={action} className="space-y-6">
      <input type="hidden" name="config" value={JSON.stringify(config)} />
      {state.error ? <Alert tone="danger">{state.error}</Alert> : null}
      {state.notice ? <Alert tone="success">{state.notice}</Alert> : null}
      {Object.keys(errors).length > 0 ? (
        <Alert tone="danger">
          {Object.entries(errors)
            .map(([path, message]) => `${path}: ${message}`)
            .join(" · ")}
        </Alert>
      ) : null}

      <PreviewPanel config={config} shopName={shopName} />

      <Card className="space-y-3">
        <label className="flex min-h-11 cursor-pointer items-center gap-3">
          <input
            type="checkbox"
            checked={config.enabled}
            onChange={(e) => set("enabled", e.target.checked)}
            className="size-5 accent-brand"
          />
          <span className="font-medium">Banner im Shop zeigen</span>
        </label>
        <p className="text-sm text-muted">
          Ausgeschaltet zeigt der Shop keinen Banner und lädt keine der Dienste unten.
        </p>
      </Card>

      <Card className="space-y-4">
        <div>
          <h2 className="font-medium">Dienste</h2>
          <p className="text-sm text-muted">
            Nur die Kennung eintragen – wawisys bindet die Dienste ein und lädt sie erst nach
            Einwilligung. Eigener Code lässt sich nicht einbinden.
          </p>
        </div>
        <Field
          label="Google-Tag-IDs (Analytics G-…, Ads AW-…)"
          htmlFor="gtagIds"
          hint="Mehrere durch Komma trennen."
          error={errors["integrations.gtagIds.0"] ?? errors["integrations.gtagIds"]}
        >
          <Input
            id="gtagIds"
            value={config.integrations.gtagIds.join(", ")}
            onChange={(e) =>
              integrations({
                gtagIds: e.target.value
                  .split(",")
                  .map((v) => v.trim().toUpperCase())
                  .filter(Boolean),
              })
            }
          />
        </Field>
        <Field
          label="Google-Ads-Conversion beim Kauf (AW-…/Label)"
          htmlFor="gtagAdsConversion"
          hint="In Google Ads unter Conversion-Aktion → Tag einrichten der Wert von „send_to“, z. B. AW-123456789/AbCdEfGh. Gesendet beim Kauf mit Bestellwert, Währung und Bestellnummer – nur mit Einwilligung in die Werbe-Cookies."
          error={errors["integrations.gtagAdsConversion"]}
        >
          <Input
            id="gtagAdsConversion"
            value={config.integrations.gtagAdsConversion}
            placeholder="AW-123456789/AbCdEfGh"
            onChange={(e) => integrations({ gtagAdsConversion: e.target.value.trim() })}
          />
        </Field>
        <Field
          label="Google-Tag-Manager-Container (GTM-…)"
          htmlFor="gtmId"
          hint="In Google Tag Manager oben neben dem Containernamen. Der Container lädt erst nach Einwilligung in die gewählte Kategorie; Käufe und Warenkorb landen im GA4-Format im dataLayer. Tags im Container dürfen nur Google-Server ansprechen – andere Dienste (Meta, TikTok …) hier eintragen, sonst blockiert sie der Shop."
          error={errors["integrations.gtmId"]}
        >
          <Input
            id="gtmId"
            value={config.integrations.gtmId}
            placeholder="GTM-ABC1234"
            onChange={(e) => integrations({ gtmId: e.target.value.trim().toUpperCase() })}
          />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Google-Tag gehört zu" htmlFor="gtagCategory">
            <select
              id="gtagCategory"
              value={config.integrations.gtagCategory}
              onChange={(e) => integrations({ gtagCategory: e.target.value })}
              className="min-h-11 w-full rounded-control border border-border bg-surface px-3"
            >
              {optional.map((c) => (
                <option key={c.key} value={c.key}>
                  {c.title}
                </option>
              ))}
            </select>
          </Field>
          <Field
            label="Meta-Pixel-ID"
            htmlFor="metaPixelId"
            error={errors["integrations.metaPixelId"]}
          >
            <Input
              id="metaPixelId"
              inputMode="numeric"
              value={config.integrations.metaPixelId}
              onChange={(e) => integrations({ metaPixelId: e.target.value.trim() })}
            />
          </Field>
        </div>
        {/* Weitere feste Dienste (K1): Kennung und Kategorie, Lade-Code bringt wawisys mit */}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field
            label="Matomo-Adresse"
            htmlFor="matomoUrl"
            hint="Cloud (https://name.matomo.cloud) oder eigener Server"
            error={errors["integrations.matomoUrl"]}
          >
            <Input
              id="matomoUrl"
              type="url"
              inputMode="url"
              placeholder="https://statistik.mein-shop.de"
              value={config.integrations.matomoUrl}
              onChange={(e) => integrations({ matomoUrl: e.target.value.trim() })}
            />
          </Field>
          <Field
            label="Matomo-Website-ID"
            htmlFor="matomoSiteId"
            error={errors["integrations.matomoSiteId"]}
          >
            <Input
              id="matomoSiteId"
              inputMode="numeric"
              value={config.integrations.matomoSiteId}
              onChange={(e) => integrations({ matomoSiteId: e.target.value.trim() })}
            />
          </Field>
          <Field
            label="TikTok-Pixel-ID"
            htmlFor="tiktokPixelId"
            error={errors["integrations.tiktokPixelId"]}
          >
            <Input
              id="tiktokPixelId"
              value={config.integrations.tiktokPixelId}
              onChange={(e) => integrations({ tiktokPixelId: e.target.value.trim().toUpperCase() })}
            />
          </Field>
          <Field
            label="Pinterest-Tag-ID"
            htmlFor="pinterestTagId"
            error={errors["integrations.pinterestTagId"]}
          >
            <Input
              id="pinterestTagId"
              inputMode="numeric"
              value={config.integrations.pinterestTagId}
              onChange={(e) => integrations({ pinterestTagId: e.target.value.trim() })}
            />
          </Field>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          {(
            [
              ["gtmCategory", "Tag Manager gehört zu"],
              ["metaCategory", "Meta Pixel gehört zu"],
              ["matomoCategory", "Matomo gehört zu"],
              ["tiktokCategory", "TikTok gehört zu"],
              ["pinterestCategory", "Pinterest gehört zu"],
            ] as const
          ).map(([key, label]) => (
            <Field key={key} label={label} htmlFor={key}>
              <select
                id={key}
                value={config.integrations[key]}
                onChange={(e) => integrations({ [key]: e.target.value })}
                className="min-h-11 w-full rounded-control border border-border bg-surface px-3"
              >
                {optional.map((c) => (
                  <option key={c.key} value={c.key}>
                    {c.title}
                  </option>
                ))}
              </select>
            </Field>
          ))}
        </div>
        <p className="text-sm text-muted">
          Dienste mit Kennung trägt wawisys selbst ins Präferenz-Center ihrer Kategorie ein – mit
          Anbieter, Zweck, Cookies und Laufzeit. Beim Widerruf werden ihre Cookies gelöscht.
        </p>
        <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm">
          <input
            type="checkbox"
            checked={config.integrations.gcmEnabled}
            onChange={(e) => integrations({ gcmEnabled: e.target.checked })}
            className="size-5 accent-brand"
          />
          Google Consent Mode v2 (empfohlen, wenn du Google-Dienste nutzt)
        </label>
      </Card>

      <Card className="space-y-5">
        <div>
          <h2 className="font-medium">Kategorien und Cookies</h2>
          <p className="text-sm text-muted">
            Was hier steht, sehen Besucher im Präferenz-Center unter „Cookie-Details“. Die Dienste
            oben kommen automatisch dazu; trag hier nur weitere ein – mit Anbieter, Zweck, Cookies
            und Laufzeit.
          </p>
        </div>
        {config.categories.map((c, ci) => (
          <fieldset key={c.key} className="space-y-3 rounded-control border border-border p-4">
            <legend className="px-1 text-sm font-medium">
              {c.title}
              {c.required ? " (immer aktiv)" : ""}
            </legend>
            <Field label="Bezeichnung" htmlFor={`cat-${c.key}-title`}>
              <Input
                id={`cat-${c.key}-title`}
                value={c.title}
                onChange={(e) => category(ci, { title: e.target.value })}
              />
            </Field>
            <Field label="Beschreibung" htmlFor={`cat-${c.key}-description`}>
              <Textarea
                id={`cat-${c.key}-description`}
                rows={3}
                value={c.description}
                onChange={(e) => category(ci, { description: e.target.value })}
              />
            </Field>
            {c.services.map((s, si) => (
              <div key={si} className="space-y-3 rounded-control bg-bg p-3">
                <div className="grid gap-3 sm:grid-cols-2">
                  {(
                    [
                      ["name", "Dienst"],
                      ["provider", "Anbieter"],
                      ["purpose", "Zweck"],
                      ["cookies", "Cookies"],
                      ["duration", "Laufzeit"],
                      ["privacyUrl", "Datenschutzerklärung (Link)"],
                    ] as const
                  ).map(([key, label]) => (
                    <Field
                      key={key}
                      label={label}
                      htmlFor={`svc-${c.key}-${si}-${key}`}
                      error={errors[`categories.${ci}.services.${si}.${key}`]}
                    >
                      <Input
                        id={`svc-${c.key}-${si}-${key}`}
                        value={s[key]}
                        onChange={(e) => service(ci, si, { [key]: e.target.value })}
                      />
                    </Field>
                  ))}
                </div>
                <Button
                  variant="ghost"
                  onClick={() => category(ci, { services: c.services.filter((_, i) => i !== si) })}
                >
                  <Trash2 aria-hidden className="size-4" />
                  Dienst entfernen
                </Button>
              </div>
            ))}
            <Button
              variant="secondary"
              onClick={() => category(ci, { services: [...c.services, { ...EMPTY_SERVICE }] })}
            >
              <Plus aria-hidden className="size-4" />
              Dienst hinzufügen
            </Button>
          </fieldset>
        ))}
      </Card>

      <Card className="space-y-4">
        <h2 className="font-medium">Texte</h2>
        <Field label="Text der Cookie-Leiste" htmlFor="bannerText">
          <Textarea
            id="bannerText"
            rows={4}
            value={config.texts.bannerText}
            onChange={(e) => texts({ bannerText: e.target.value })}
          />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Linktext Datenschutz" htmlFor="policyLabel">
            <Input
              id="policyLabel"
              value={config.texts.policyLabel}
              onChange={(e) => texts({ policyLabel: e.target.value })}
            />
          </Field>
          <Field
            label="Link Datenschutz"
            htmlFor="policyUrl"
            hint="Im Shop: /datenschutz"
            error={errors["texts.policyUrl"]}
          >
            <Input
              id="policyUrl"
              value={config.texts.policyUrl}
              onChange={(e) => texts({ policyUrl: e.target.value })}
            />
          </Field>
          {(
            [
              ["btnAccept", "Knopf „Alle akzeptieren“"],
              ["btnReject", "Knopf „Ablehnen“"],
              ["btnSettings", "Knopf „Einstellungen“"],
              ["centerTitle", "Titel des Präferenz-Centers"],
            ] as const
          ).map(([key, label]) => (
            <Field key={key} label={label} htmlFor={key}>
              <Input
                id={key}
                value={config.texts[key]}
                onChange={(e) => texts({ [key]: e.target.value })}
              />
            </Field>
          ))}
        </div>
        <Field label="Einleitung im Präferenz-Center" htmlFor="introText">
          <Textarea
            id="introText"
            rows={4}
            value={config.texts.introText}
            onChange={(e) => texts({ introText: e.target.value })}
          />
        </Field>
      </Card>

      <Card className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-medium">Aussehen</h2>
          <Button
            variant="secondary"
            onClick={() =>
              colors({ primaryBg: brandColor, accent: brandColor, toggleOn: brandColor })
            }
          >
            Hauptfarbe des Shops übernehmen
          </Button>
        </div>
        <div className="grid gap-4 sm:grid-cols-3">
          {COLORS.map(([key, label]) => (
            <Field key={key} label={label} htmlFor={`color-${key}`}>
              <div className="flex items-center gap-3">
                <input
                  type="color"
                  id={`color-${key}`}
                  value={config.design.colors[key]}
                  onChange={(e) => colors({ [key]: e.target.value })}
                  className="h-11 w-16 cursor-pointer rounded-control border border-border bg-surface"
                />
                <span className="font-mono text-sm">{config.design.colors[key]}</span>
              </div>
            </Field>
          ))}
        </div>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Cookie-Leiste" htmlFor="position">
            <select
              id="position"
              value={config.design.position}
              onChange={(e) => design({ position: e.target.value as "top" | "bottom" })}
              className="min-h-11 w-full rounded-control border border-border bg-surface px-3"
            >
              <option value="bottom">unten</option>
              <option value="top">oben</option>
            </select>
          </Field>
          <Field label="Ecken der Knöpfe (px)" htmlFor="btnRadius">
            <Input
              id="btnRadius"
              type="number"
              min={0}
              max={40}
              value={config.design.btnRadius}
              onChange={(e) => design({ btnRadius: Number(e.target.value) || 0 })}
            />
          </Field>
          <Field label="Ecken des Fensters (px)" htmlFor="modalRadius">
            <Input
              id="modalRadius"
              type="number"
              min={0}
              max={40}
              value={config.design.modalRadius}
              onChange={(e) => design({ modalRadius: Number(e.target.value) || 0 })}
            />
          </Field>
        </div>
        <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm">
          <input
            type="checkbox"
            checked={config.design.btnUppercase}
            onChange={(e) =>
              design({ btnUppercase: e.target.checked, headingUppercase: e.target.checked })
            }
            className="size-5 accent-brand"
          />
          Knöpfe und Überschriften in Großbuchstaben
        </label>
      </Card>

      <Card className="space-y-3">
        <h2 className="font-medium">Protokoll</h2>
        <Field
          label="Aufbewahren (Tage)"
          htmlFor="logRetentionDays"
          hint="Zwischen 30 Tagen und 10 Jahren; Standard 3 Jahre."
        >
          <Input
            id="logRetentionDays"
            type="number"
            min={30}
            max={3650}
            value={config.general.logRetentionDays}
            onChange={(e) =>
              set("general", {
                ...config.general,
                logRetentionDays: Number(e.target.value) || 1095,
              })
            }
          />
        </Field>
      </Card>

      <div className="sticky bottom-20 z-10 flex justify-end md:bottom-4">
        <Button type="submit" disabled={pending} className="w-full shadow-sm sm:w-auto">
          {pending ? "Speichert …" : "Speichern"}
        </Button>
      </div>
    </form>
  );
}
