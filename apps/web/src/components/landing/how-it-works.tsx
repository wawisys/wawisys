import type { ReactNode } from "react";
import { Bar, Heading, Mock, MockRow, Pill, Section } from "./parts";

export function HowItWorks() {
  return (
    <Section tone="alt">
      <Heading
        title="So funktioniert’s"
        lead="Sechs Schritte bis zum Livegang – die wichtigsten drei:"
      />
      <ol className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
        <Step
          no="01"
          title="Firma anlegen"
          text="E-Mail, Firmenname, fertig. Dein Shop läuft sofort unter einer eigenen Adresse."
        >
          <MockRow>
            <span className="text-muted">Firmenname</span>
            <span>nordfaden</span>
          </MockRow>
          <MockRow>
            <span className="text-muted">USt-ID</span>
            <span className="font-mono">DE…</span>
          </MockRow>
          <MockRow>
            <span className="text-muted">Shop-Adresse</span>
            <span className="truncate font-mono">nordfaden.wawisys.com</span>
          </MockRow>
        </Step>
        <Step
          no="02"
          title="Artikel holen"
          text="Von Hand, per CSV oder aus deinem alten Shop – mit Bildern, Varianten und Bestand."
        >
          <MockRow>
            <span>Artikel</span>
            <span className="font-mono text-muted">aus Shopify</span>
          </MockRow>
          <Bar />
          <MockRow>
            <span>Bestand</span>
            <Pill tone="paid">übernommen</Pill>
          </MockRow>
          <MockRow>
            <span>Weiterleitungen</span>
            <Pill tone="paid">aktiv</Pill>
          </MockRow>
        </Step>
        <Step
          no="03"
          title="Live gehen"
          text="Zahlung verbinden, Rechtstexte ausfüllen, eigene Domain eintragen – das Zertifikat kommt automatisch."
        >
          <MockRow>
            <span className="truncate font-mono">nordfaden.de</span>
            <Pill tone="paid">live</Pill>
          </MockRow>
          <MockRow>
            <span>Mollie · Vorkasse</span>
            <Pill tone="paid">verbunden</Pill>
          </MockRow>
          <MockRow>
            <span className="truncate">Impressum, AGB, Widerruf</span>
            <Pill tone="paid">ausgefüllt</Pill>
          </MockRow>
        </Step>
      </ol>
    </Section>
  );
}

function Step({
  no,
  title,
  text,
  children,
}: {
  no: string;
  title: string;
  text: string;
  children: ReactNode;
}) {
  return (
    <li className="flex flex-col gap-2.5 rounded-card border border-border bg-surface p-5">
      <Mock>{children}</Mock>
      <p className="mt-1.5 text-sm font-semibold text-brand">{no}</p>
      <h3 className="text-[1.0625rem] font-semibold tracking-tight">{title}</h3>
      <p className="text-muted">{text}</p>
    </li>
  );
}
