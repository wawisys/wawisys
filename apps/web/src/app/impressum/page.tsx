import type { Metadata } from "next";
import { LegalPage } from "@/components/legal-page";
import { BETREIBER } from "@/lib/site";

export const metadata: Metadata = {
  title: "Impressum",
  robots: { index: false, follow: true },
  alternates: { canonical: "/impressum" },
};

/** Impressum nach § 5 DDG – Aufbau wie bei den anderen Projekten von Len (wanalyse); Daten aus @wawisys/legal */
export default function Impressum() {
  const address = (
    <address className="not-italic">
      {[BETREIBER.name, ...BETREIBER.anschrift].map((line) => (
        <span key={line} className="block">
          {line}
        </span>
      ))}
    </address>
  );
  return (
    <LegalPage title="Impressum">
      <h2>Angaben gemäß § 5 DDG</h2>
      {address}
      <p>Vertreten durch den Geschäftsführer {BETREIBER.geschaeftsfuehrer}</p>

      <h2>Kontakt</h2>
      <p>
        E-Mail:{" "}
        <a
          href={`mailto:${BETREIBER.kontakt}`}
          className="inline-flex min-h-11 items-center text-brand-text underline underline-offset-2"
        >
          {BETREIBER.kontakt}
        </a>
      </p>

      <h2>Eintragung im Handelsregister</h2>
      <p>
        Registergericht: {BETREIBER.registergericht}
        <br />
        Registernummer: {BETREIBER.registernummer}
      </p>

      <h2>Umsatzsteuer-Identifikationsnummer</h2>
      <p>
        Umsatzsteuer-Identifikationsnummer gemäß § 27 a Umsatzsteuergesetz:{" "}
        <span className="font-mono">{BETREIBER.ustId}</span>
      </p>

      <h2>Verantwortlich für den Inhalt nach § 18 Abs. 2 MStV</h2>
      <address className="not-italic">
        {[BETREIBER.geschaeftsfuehrer, ...BETREIBER.anschrift].map((line) => (
          <span key={line} className="block">
            {line}
          </span>
        ))}
      </address>

      {/* Kein Hinweis auf die EU-OS-Plattform: Sie wurde am 20.07.2025 eingestellt. */}
      <h2>Verbraucherstreitbeilegung / Universalschlichtungsstelle</h2>
      <p>
        Zur Teilnahme an einem Streitbeilegungsverfahren vor einer Verbraucherschlichtungsstelle
        sind wir nicht verpflichtet und nicht bereit.
      </p>
    </LegalPage>
  );
}
