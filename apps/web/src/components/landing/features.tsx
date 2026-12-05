import { Heading, Section } from "./parts";

const FEATURES = [
  {
    title: "Mobiler Shop",
    text: "Ein schnelles Template – Logo, Markenfarbe und Schrift anpassen, fertig.",
  },
  {
    title: "Zahlung über Mollie",
    text: "Karte, PayPal, Klarna, Apple Pay und mehr – das Geld geht direkt an dich. Dazu Vorkasse.",
  },
  { title: "Rechnungen", text: "Fortlaufende Nummern, PDF, Versand per Mail." },
  {
    title: "Eigene Domain",
    text: "DNS-Eintrag setzen, wir prüfen und holen das Zertifikat.",
  },
  {
    title: "Rechtstexte-Pflicht",
    text: "Ohne Impressum, AGB, Widerruf und Datenschutz geht kein Shop live.",
  },
  {
    title: "API und Webhooks",
    text: "API-Schlüssel mit Berechtigungen, Ereignisse wie order.created.",
  },
];

export function Features() {
  return (
    <Section id="funktionen">
      <Heading
        title="Alles, was ein Shop braucht"
        lead="Kein Theme-Code, keine Plugin-Sammlung. Das Wichtige ist eingebaut."
      />
      <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {FEATURES.map((f) => (
          <li
            key={f.title}
            className="flex flex-col gap-2.5 rounded-card border border-border bg-surface p-5"
          >
            <h3 className="text-[1.0625rem] font-semibold tracking-tight">{f.title}</h3>
            <p className="text-muted">{f.text}</p>
          </li>
        ))}
      </ul>
    </Section>
  );
}
