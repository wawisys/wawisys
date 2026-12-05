"use client";

import { useState } from "react";
import { buttonClass } from "@wawisys/ui";
import {
  euro,
  monthlyEquivalent,
  PLANS,
  PRICING_NOTE,
  savingPercent,
  signupUrl,
  VAT_NOTE,
  type Billing,
} from "@/lib/pricing";
import { Heading, Section } from "./parts";

const OPTIONS: [Billing, string][] = [
  ["monthly", "Monatlich"],
  ["yearly", "Jährlich"],
];

/** Preise mit Umschalter Monatlich | Jährlich (Standard: monatlich, Len 26.10.), ohne Speicherung */
export function Pricing() {
  const [billing, setBilling] = useState<Billing>("monthly");
  const yearly = billing === "yearly";

  return (
    <Section id="preise" tone="alt">
      <Heading
        title="Preise"
        lead="Ein Tarif für jede Phase deines Shops – ohne Umsatzbeteiligung."
      />

      <div
        role="group"
        aria-label="Abrechnung"
        className="mb-8 inline-flex rounded-full border border-border bg-surface p-1"
      >
        {OPTIONS.map(([value, label]) => (
          <button
            key={value}
            type="button"
            aria-pressed={billing === value}
            onClick={() => setBilling(value)}
            className={`min-h-11 min-w-28 rounded-full px-4 text-sm font-medium transition-colors ${billing === value ? "bg-brand text-brand-contrast" : "text-muted hover:text-text"}`}
          >
            {label}
          </button>
        ))}
      </div>

      <ul className="grid gap-5 pt-3 md:grid-cols-3">
        {PLANS.map((plan) => (
          <li
            key={plan.id}
            className={`relative flex flex-col gap-4 rounded-card border bg-surface p-6 ${plan.popular ? "border-brand ring-1 ring-brand" : "border-border"}`}
          >
            {plan.popular ? (
              <span className="absolute -top-3 left-6 rounded-full bg-brand px-3 py-0.5 text-xs font-semibold text-brand-contrast">
                Beliebt
              </span>
            ) : null}
            <div>
              <h3 className="text-xl font-semibold tracking-tight">{plan.name}</h3>
              <p className="text-sm text-muted">{plan.tagline}</p>
            </div>

            <div aria-live="polite">
              <p className="flex items-baseline gap-1.5">
                <span className="font-mono text-3xl font-semibold tracking-tight">
                  {euro(yearly ? plan.yearlyCents : plan.monthlyCents)}
                </span>
                <span className="text-sm text-muted">/ {yearly ? "Jahr" : "Monat"}</span>
              </p>
              {/* Feste Höhe: beim Umschalten springt nichts */}
              <p className="mt-1 flex min-h-6 flex-wrap items-center gap-2 text-sm text-muted">
                {yearly ? (
                  <>
                    <span>entspricht {euro(monthlyEquivalent(plan))} / Monat</span>
                    <span className="rounded-full bg-brand-soft px-2 py-0.5 text-xs font-semibold text-brand-text">
                      spart {savingPercent(plan)} %
                    </span>
                  </>
                ) : (
                  <span>monatlich kündbar</span>
                )}
              </p>
            </div>

            <ul className="flex flex-1 flex-col gap-2 text-sm">
              {plan.features.map((feature) => (
                <li key={feature} className="flex gap-2.5">
                  <span aria-hidden className="mt-2 size-1.5 flex-none rounded-full bg-brand" />
                  {feature}
                </li>
              ))}
            </ul>

            <a
              href={signupUrl(plan.id, billing)}
              className={buttonClass(plan.popular ? "primary" : "secondary", "w-full")}
            >
              Jetzt starten
            </a>
          </li>
        ))}
      </ul>

      <p className="mx-auto mt-8 max-w-2xl text-center">{PRICING_NOTE}</p>
      <p className="mt-1 text-center text-sm text-muted">{VAT_NOTE}</p>
    </Section>
  );
}
