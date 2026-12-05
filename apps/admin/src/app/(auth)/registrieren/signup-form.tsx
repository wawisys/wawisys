"use client";

import { useActionState, useState } from "react";
import { slugify } from "@wawisys/db/slug";
import { LEGAL_URLS } from "@wawisys/legal";
import { Alert, Button, Field, Input } from "@wawisys/ui";
import { SLUG_PLACEHOLDER } from "@/lib/slug-placeholder";
import { signUp, type FormState } from "../actions";

export function SignupForm({
  exampleUrl,
  tariff,
  cloudTerms = true,
}: {
  exampleUrl: string;
  /** AGB/AVV des Cloud-Betreibers bestätigen lassen (selbst gehostet nicht) */
  cloudTerms?: boolean;
  /** Tarif aus dem Link der Website (?plan=…&billing=…) – nach der Bestätigung zu Einstellungen → Abo-Tarif */
  tariff?: { plan: string; billing: string };
}) {
  const [state, action, pending] = useActionState<FormState, FormData>(signUp, {});
  const [company, setCompany] = useState(state.values?.companyName ?? "");
  const [slug, setSlug] = useState(state.values?.slug ?? "");
  // Slug folgt dem Firmennamen, bis jemand ihn selbst ändert
  const [slugTouched, setSlugTouched] = useState(Boolean(state.values?.slug));
  const errors = state.fieldErrors ?? {};

  return (
    <form action={action} className="space-y-4" noValidate>
      {tariff ? (
        <>
          <input type="hidden" name="plan" value={tariff.plan} />
          <input type="hidden" name="billing" value={tariff.billing} />
        </>
      ) : null}
      {state.error ? <Alert tone="danger">{state.error}</Alert> : null}
      <Field label="Firmenname" htmlFor="companyName" error={errors.companyName}>
        <Input
          id="companyName"
          name="companyName"
          autoComplete="organization"
          required
          value={company}
          aria-invalid={Boolean(errors.companyName)}
          onChange={(e) => {
            setCompany(e.target.value);
            if (!slugTouched) setSlug(slugify(e.target.value));
          }}
        />
      </Field>
      <Field
        label="Shop-Adresse"
        htmlFor="slug"
        error={errors.slug}
        hint={exampleUrl.replace(SLUG_PLACEHOLDER, slug || "deine-firma")}
      >
        <Input
          id="slug"
          name="slug"
          required
          value={slug}
          autoCapitalize="none"
          spellCheck={false}
          aria-invalid={Boolean(errors.slug)}
          onChange={(e) => {
            setSlugTouched(true);
            setSlug(e.target.value.toLowerCase());
          }}
        />
      </Field>
      <Field label="E-Mail-Adresse" htmlFor="email" error={errors.email}>
        <Input
          id="email"
          name="email"
          type="email"
          autoComplete="email"
          required
          defaultValue={state.values?.email}
          aria-invalid={Boolean(errors.email)}
        />
      </Field>
      <Field
        label="Passwort"
        htmlFor="password"
        error={errors.password}
        hint="Mindestens 10 Zeichen."
      >
        <Input
          id="password"
          name="password"
          type="password"
          autoComplete="new-password"
          required
          aria-invalid={Boolean(errors.password)}
        />
      </Field>
      {/* Pflicht (Len, 27.10.): AGB mit AVV und Unternehmereigenschaft – nie vorausgewählt */}
      {cloudTerms ? (
        <div className="space-y-1">
          <label className="flex min-h-11 cursor-pointer items-start gap-3 text-sm">
            <input
              type="checkbox"
              name="acceptTerms"
              required
              aria-invalid={Boolean(errors.acceptTerms)}
              aria-describedby={errors.acceptTerms ? "acceptTerms-error" : undefined}
              className="mt-0.5 size-5 shrink-0 accent-brand"
            />
            <span>
              Ich akzeptiere die{" "}
              <a href={LEGAL_URLS.terms} target="_blank" rel="noreferrer" className="underline">
                AGB
              </a>{" "}
              einschließlich des{" "}
              <a href={LEGAL_URLS.dpa} target="_blank" rel="noreferrer" className="underline">
                Auftragsverarbeitungsvertrags
              </a>{" "}
              und bestätige, als Unternehmer zu handeln.
            </span>
          </label>
          {errors.acceptTerms ? (
            <p id="acceptTerms-error" className="text-sm text-danger">
              {errors.acceptTerms}
            </p>
          ) : null}
        </div>
      ) : null}
      <Button type="submit" className="w-full" disabled={pending}>
        Registrieren
      </Button>
    </form>
  );
}
