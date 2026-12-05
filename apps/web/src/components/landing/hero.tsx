import type { ReactNode } from "react";
import { buttonClass } from "@wawisys/ui";
import { LINKS } from "@/lib/site";
import { Pill } from "./parts";

const CHIPS = ["Am Handy bedienbar", "Umzug in einem Lauf", "Mit Claude – optional"];

export function Hero() {
  return (
    <section id="hero" className="py-12 lg:pt-18 lg:pb-22">
      <div className="mx-auto grid max-w-6xl items-center gap-12 px-4 lg:grid-cols-[1fr_1.1fr]">
        <div>
          <h1 className="text-[clamp(2.25rem,5vw,3.25rem)] leading-[1.08] font-semibold tracking-[-0.035em]">
            Dein Lager, dein Shop, deine Bestellungen.{" "}
            <span className="text-brand">In einer App.</span>
          </h1>
          <p className="mt-5 mb-7 max-w-xl text-lg text-muted">
            Artikel anlegen, Bestand buchen, Bestellungen versenden – am Schreibtisch oder am Handy.
            Dein Shop läuft sofort unter deiner eigenen Adresse, später auf deiner eigenen Domain.
          </p>
          <div className="mb-6 flex flex-wrap gap-2.5">
            <a href={LINKS.signup} className={buttonClass("primary", "px-5 text-[0.9375rem]")}>
              Jetzt starten
            </a>
            <a href={LINKS.demo} className={buttonClass("secondary", "px-5 text-[0.9375rem]")}>
              Demo-Shop ansehen
            </a>
          </div>
          <ul className="flex flex-wrap gap-2 text-[0.8125rem]">
            <li className="inline-flex min-h-7.5 items-center gap-1.5 rounded-full border border-border px-3">
              <span aria-hidden className="size-1.5 rounded-full bg-brand" />
              Gehostet in Deutschland
            </li>
            {CHIPS.map((chip) => (
              <li
                key={chip}
                className="inline-flex min-h-7.5 items-center rounded-full border border-border px-3"
              >
                {chip}
              </li>
            ))}
          </ul>
        </div>
        <HeroVisual />
      </div>
    </section>
  );
}

/** Dashboard im Browser-Rahmen und Shop „nordfaden“ im Handy – reine Dekoration */
function HeroVisual() {
  return (
    <div aria-hidden className="relative pb-7">
      <div className="overflow-hidden rounded-[14px] border border-border bg-surface shadow-[0_12px_40px_-12px] shadow-text/15">
        <div className="flex items-center gap-1.5 border-b border-border bg-surface-2 px-3 py-2.5">
          <i className="size-2.25 rounded-full bg-border" />
          <i className="size-2.25 rounded-full bg-border" />
          <i className="size-2.25 rounded-full bg-border" />
          <span className="ml-2.5 flex-1 rounded-md border border-border bg-surface px-2.5 py-0.5 font-mono text-xs text-muted">
            app.wawisys.com
          </span>
        </div>
        <div className="grid min-h-85 text-xs sm:grid-cols-[150px_1fr]">
          <div className="hidden flex-col gap-0.5 border-r border-border px-2 py-3 sm:flex">
            <b className="px-2 pt-0.5 pb-2.5 text-[0.8125rem]">nordfaden</b>
            {["Start", "Artikel", "Bestellungen", "Kunden", "Lager", "Einstellungen"].map(
              (item, i) => (
                <span
                  key={item}
                  className={`rounded-md px-2 py-1.5 ${i === 0 ? "bg-brand-soft font-medium text-text" : "text-muted"}`}
                >
                  {item}
                </span>
              ),
            )}
          </div>
          <div className="flex flex-col gap-3 bg-bg p-3.5">
            <div className="grid grid-cols-3 gap-2">
              {[
                ["Umsatz heute", "486,40 €"],
                ["Offen", "3"],
                ["Niedriger Bestand", "2"],
              ].map(([label, value]) => (
                <div key={label} className="rounded-[10px] border border-border bg-surface p-2.5">
                  <small className="block text-muted">{label}</small>
                  <strong className="font-mono text-base font-medium">{value}</strong>
                </div>
              ))}
            </div>
            <div className="rounded-[10px] border border-border bg-surface">
              <div className="flex justify-between border-b border-border px-2.5 py-2 font-semibold">
                <span>Bestellungen</span>
                <span className="font-normal text-muted">Alle</span>
              </div>
              <OrderRow no="1004" title="Merino-Mütze · 2×" amount="79,80 €">
                <span className="flip inline-grid">
                  <Pill tone="new">Neu</Pill>
                  <Pill tone="paid">Bezahlt</Pill>
                </span>
              </OrderRow>
              <OrderRow no="1003" title="Leinenschal Sand" amount="54,00 €">
                <Pill tone="paid">Bezahlt</Pill>
              </OrderRow>
              <OrderRow no="1002" title="Socken Merino 3er" amount="29,90 €">
                <Pill tone="sent">Versendet</Pill>
              </OrderRow>
            </div>
            <div className="rounded-[10px] border border-border bg-surface">
              <div className="border-b border-border px-2.5 py-2 font-semibold">
                Läuft bald leer
              </div>
              <div className="grid grid-cols-[44px_1fr_auto] items-center gap-2.5 px-2.5 py-1.75 sm:grid-cols-[52px_1fr_auto]">
                <span className="font-mono">NF-104</span>
                <span>Merino-Mütze Petrol</span>
                <Pill tone="low">noch 3</Pill>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="absolute right-1 bottom-0 w-33 rounded-[26px] border border-border bg-surface p-2 shadow-[0_20px_50px_-16px] shadow-text/30 sm:-right-1.5 sm:w-42">
        <div className="overflow-hidden rounded-[19px] border border-border text-[0.625rem]">
          <div className="flex h-4.5 items-center justify-center">
            <i className="h-1.25 w-10.5 rounded-full bg-border" />
          </div>
          <div className="flex justify-between px-2.5 py-1.5 font-bold">
            <span>nordfaden</span>
            <span>☰</span>
          </div>
          <div className="mx-2 flex h-18.5 items-end rounded-[10px] bg-linear-140 from-brand-soft to-surface-2 p-2 text-xs font-semibold">
            Neu: Leinen für den Herbst
          </div>
          <div className="grid grid-cols-2 gap-1.5 p-2">
            {["Mütze", "Schal"].map((item) => (
              <div key={item} className="rounded-lg border border-border p-1">
                <i className="mb-1 block h-11 rounded-[5px] bg-surface-2" />
                {item}
              </div>
            ))}
          </div>
          <div className="mx-2 mb-2 grid h-6.5 place-items-center rounded-[7px] bg-brand font-semibold text-brand-contrast">
            In den Warenkorb
          </div>
        </div>
      </div>
    </div>
  );
}

function OrderRow({
  no,
  title,
  amount,
  children,
}: {
  no: string;
  title: string;
  amount: string;
  children: ReactNode;
}) {
  return (
    <div className="grid grid-cols-[44px_1fr_auto] items-center gap-2.5 border-b border-border px-2.5 py-1.75 last:border-b-0 sm:grid-cols-[52px_1fr_auto_auto]">
      <span className="font-mono">#{no}</span>
      <span className="truncate">{title}</span>
      {children}
      <span className="hidden font-mono text-muted sm:inline">{amount}</span>
    </div>
  );
}
