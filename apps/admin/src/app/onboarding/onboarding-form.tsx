"use client";

import { useActionState, useState } from "react";
import { slugify } from "@wawisys/db/slug";
import { Alert, Button, Field, Input } from "@wawisys/ui";
import { SLUG_PLACEHOLDER } from "@/lib/slug-placeholder";
import type { FormState } from "../(auth)/actions";
import { createCompany } from "./actions";

interface Props {
  exampleUrl: string;
  companyName: string;
  slug: string;
}

export function OnboardingForm({ exampleUrl, companyName, slug: initialSlug }: Props) {
  const [state, action, pending] = useActionState<FormState, FormData>(createCompany, {});
  const [company, setCompany] = useState(state.values?.companyName ?? companyName);
  const [slug, setSlug] = useState(state.values?.slug ?? initialSlug);
  const [slugTouched, setSlugTouched] = useState(Boolean(initialSlug));
  const errors = state.fieldErrors ?? {};

  return (
    <form action={action} className="space-y-4" noValidate>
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
      <Button type="submit" className="w-full" disabled={pending}>
        Firma und Shop anlegen
      </Button>
    </form>
  );
}
