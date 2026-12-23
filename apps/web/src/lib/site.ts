/*
 * Adressen und Inhalte der Marketing-Seite an einer Stelle (Vorlage: docs/design/startseite.html).
 * Nur belegte Aussagen: keine Kennzahlen, Kundenlogos oder Bewertungen. Preise: lib/pricing.ts.
 */

import { pricingAnswer } from "./pricing";
import { APP_URL, SITE_URL } from "./urls";

export { APP_URL, SITE_URL };

export const LINKS = {
  signup: `${APP_URL}/registrieren`,
  login: `${APP_URL}/login`,
  demo: "https://demo.wawisys.com",
  github: "https://github.com/wawisys/wawisys",
  selfHosting: "https://github.com/wawisys/wawisys/blob/main/docs/SELBST-HOSTEN.md",
} as const;

export const NAV = [
  { label: "Funktionen", href: "/#funktionen" },
  { label: "Umzug", href: "/#umzug" },
  { label: "Claude", href: "/#claude" },
  { label: "Apps", href: "/apps" },
  { label: "Preise", href: "/#preise" },
  { label: "Blog", href: "/blog" },
] as const;

/** Quellen des Umzugs – als Text, ohne fremde Logos */
export const SOURCES = [
  "Shopify",
  "WooCommerce",
  "Shopware 6",
  "plentyONE",
  "weclapp",
  "Billbee",
  "CSV",
] as const;

export const FAQ = [
  { q: "Was kostet wawisys?", a: pricingAnswer() },
  {
    q: "Kann ich den Tarif wechseln?",
    a: "Ja, jederzeit. Ein Upgrade gilt sofort, ein Downgrade zum Ende des laufenden Abrechnungszeitraums.",
  },
  {
    q: "Was passiert, wenn ich im Start-Tarif mehr als 20 Bestellungen habe?",
    a: "Dein Shop läuft weiter. Wir informieren dich und schlagen ein Upgrade auf Shop vor – es geht keine Bestellung verloren.",
  },
  {
    q: "Kann ich meinen bestehenden Shop übernehmen?",
    a: "Ja. Shopify, WooCommerce, Shopware 6, plentyONE, weclapp und Billbee per API, alles andere per CSV. Alte Adressen werden weitergeleitet.",
  },
  {
    q: "Brauche ich eine eigene Domain?",
    a: "Nein. Dein Shop läuft sofort unter deinname.wawisys.com. Eine eigene Domain kannst du jederzeit verbinden.",
  },
  {
    q: "Welche Zahlarten gibt es?",
    a: "Über Mollie: Karte, PayPal, Klarna, Apple Pay, iDEAL und mehr – das Geld geht direkt an dich. Außerdem PayPal und Stripe mit deinem eigenen Konto, Vorkasse per Überweisung und Kauf auf Rechnung für Kunden, die du freigibst.",
  },
  { q: "Wo liegen meine Daten?", a: "Bei mittwald in Deutschland." },
  {
    q: "Ist wawisys Open Source?",
    a: "Ja. Der Quellcode steht unter der AGPL-3.0 auf GitHub. Du nutzt die wawisys Cloud oder betreibst wawisys selbst auf deinem Server – dann ohne Tarife und Grenzen.",
  },
  {
    q: "Muss ich Claude nutzen?",
    a: "Nein. Claude ist ein optionaler Zugang und erst aktiv, wenn du es selbst verbindest.",
  },
] as const;

export const FOOTER = [
  {
    title: "Produkt",
    links: [
      { label: "Funktionen", href: "/#funktionen" },
      { label: "Preise", href: "/#preise" },
      { label: "Demo-Shop", href: LINKS.demo },
      { label: "Apps", href: "/apps" },
      { label: "Blog", href: "/blog" },
    ],
  },
  {
    title: "Umzug von",
    links: [
      { label: "Shopify" },
      { label: "WooCommerce" },
      { label: "Shopware 6" },
      { label: "plentyONE, weclapp, Billbee" },
    ],
  },
  {
    title: "Entwickler",
    links: [
      { label: "API & Webhooks", href: `${APP_URL}/api/v1/openapi.json` },
      { label: "Claude-MCP", href: "/#claude" },
      { label: "App einreichen", href: "/apps#entwickler" },
      { label: "Quellcode auf GitHub", href: LINKS.github },
      { label: "Selbst hosten", href: LINKS.selfHosting },
    ],
  },
  {
    title: "Rechtliches",
    links: [
      { label: "Impressum", href: "/impressum" },
      { label: "Datenschutz", href: "/datenschutz" },
      { label: "AGB", href: "/agb" },
      { label: "Auftragsverarbeitung (AVV)", href: "/avv" },
      { label: "Unterauftragsverarbeiter", href: "/unterauftragsverarbeiter" },
    ],
  },
] as const;

/** Betreiber – zentral in @wawisys/legal (Studio Luy UG seit 27.10.2026) */
export { OPERATOR as BETREIBER } from "@wawisys/legal";
