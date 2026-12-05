import type { Metadata } from "next";
import Link from "next/link";
import { BILLING_LABELS, PAYMENT_GRACE_DAYS, PLANS, VAT_PERCENT } from "@wawisys/db/plans";
import { LegalPage } from "@/components/legal-page";
import { euro } from "@/lib/pricing";
import { LEGAL_VERSIONS, versionLabel } from "@wawisys/legal";
import { BETREIBER } from "@/lib/site";

export const metadata: Metadata = {
  title: "AGB",
  robots: { index: false, follow: true },
  alternates: { canonical: "/agb" },
};

const LINK = "text-brand-text underline underline-offset-2";

/*
 * Allgemeine Geschäftsbedingungen von wawisys (Len, 26.10.2026). Geschrieben wie bei wanalyse:
 * aus dem, was die Anwendung tut – Preise aus packages/db/src/plans.ts, Frist und Kündigung wie
 * in lib/billing.ts (Phase T). Von Len geprüft freigegeben (26.10.); Änderungen nur mit neuem Stand.
 *
 * Stand 27.10.2026 (Len): Betreiber jetzt Studio Luy UG; Abschnitt 6 um den Meldeweg nach dem
 * Digital Services Act ergänzt, Abschnitt 7 verweist auf den AVV als Bestandteil. ENTWURF dieser
 * Ergänzungen – vor Livegang anwaltlich prüfen lassen (LEGAL_TODO.md). Der Stand kommt aus
 * @wawisys/legal; wer sich registriert, stimmt genau diesem Stand zu.
 */
export default function Agb() {
  return (
    <LegalPage title="Allgemeine Geschäftsbedingungen">
      <h2>1. Anbieter und Geltung</h2>
      <p>
        wawisys wird betrieben von {BETREIBER.name}, {BETREIBER.anschrift.join(", ")} (siehe{" "}
        <Link href="/impressum" className={LINK}>
          Impressum
        </Link>
        ). Diese Bedingungen gelten für die Nutzung von wawisys unter app.wawisys.com und für die
        Shops, die Händler damit betreiben. wawisys richtet sich ausschließlich an Unternehmer im
        Sinne von § 14 BGB.
      </p>

      <h2>2. Was wawisys leistet</h2>
      <p>
        wawisys ist eine Warenwirtschaft mit Online-Shop: Artikel, Bestand, Bestellungen, Rechnungen
        und ein Shop unter einer Subdomain von wawisys.com oder einer eigenen Domain. Gehostet wird
        in Deutschland. Den Funktionsumfang je Tarif beschreibt die{" "}
        <Link href="/#preise" className={LINK}>
          Preisübersicht
        </Link>
        .
      </p>
      <p>
        Verträge über die Waren im Shop schließt der Händler mit seinen Kunden – wawisys ist daran
        nicht beteiligt. Für Sortiment, Preise, Rechtstexte des Shops und die Erfüllung der
        Bestellungen ist der Händler verantwortlich. Zahlungen seiner Kunden gehen über Mollie
        direkt an den Händler; wawisys nimmt kein Kundengeld an und behält keine Umsatzbeteiligung
        ein.
      </p>

      <h2>3. Tarife und Preise</h2>
      <ul className="list-disc space-y-1 pl-5">
        {PLANS.map((plan) => (
          <li key={plan.id}>
            <b className="text-text">{plan.name}:</b> {euro(plan.monthlyCents)} je Monat oder{" "}
            {euro(plan.yearlyCents)} je Jahr
          </li>
        ))}
      </ul>
      <p>
        Alle Preise zuzüglich {VAT_PERCENT} % Umsatzsteuer. Die Leistungen und Grenzen der Tarife
        (Bestellungen, Artikel, Nutzer) stehen in der Preisübersicht. Ein Abo behält den Preis, zu
        dem es abgeschlossen wurde; eine Preiserhöhung für laufende Abos kündigen wir mindestens
        sechs Wochen vorher an, und du kannst bis dahin kündigen.
      </p>

      <h2>4. Zahlung über PayPal</h2>
      <p>
        Die Tarife werden ausschließlich über ein PayPal-Abonnement abgerechnet, jeweils im Voraus
        für den gewählten Zeitraum ({BILLING_LABELS.monthly} oder {BILLING_LABELS.yearly}). Dafür
        brauchst du ein PayPal-Konto; es gelten zusätzlich die Bedingungen von PayPal.
      </p>
      <p>
        Kann PayPal einen Betrag nicht abbuchen, informieren wir dich. Wird die Zahlung nicht
        innerhalb von {PAYMENT_GRACE_DAYS} Tagen nachgeholt, schließen wir deinen Shop für Besucher.
        Deine Daten bleiben erhalten; mit der Zahlung öffnet der Shop wieder.
      </p>

      <h2>5. Laufzeit, Tarifwechsel und Kündigung</h2>
      <p>
        Ein Abo verlängert sich um den gewählten Zeitraum, bis es gekündigt wird. Du kündigst
        jederzeit unter Einstellungen → Abo-Tarif oder in deinem PayPal-Konto; das Abo gilt dann bis
        zum Ende des bezahlten Zeitraums. Bereits bezahlte Zeiträume erstatten wir nicht anteilig –
        außer beim Wechsel in einen höheren Tarif.
      </p>
      <p>
        Ein Wechsel in einen höheren Tarif gilt sofort; den nicht genutzten Rest der letzten Zahlung
        für den bisherigen Tarif erstatten wir anteilig über PayPal. Ein Wechsel in einen
        niedrigeren Tarif gilt zum Ende des laufenden Zeitraums und setzt voraus, dass Artikel und
        Nutzer in dessen Grenzen passen. Überschreitet ein Start-Tarif die Zahl der Bestellungen,
        läuft der Shop weiter – wir informieren dich und schlagen einen Wechsel vor; es geht keine
        Bestellung verloren.
      </p>
      <p>
        Endet das Abo oder bleibt eine Zahlung 30 Tage offen, schließen wir deinen Shop für Kunden.
        Deine Daten bleiben erhalten; mit einem neuen Abo öffnest du ihn wieder.
      </p>

      <h2>6. Deine Pflichten</h2>
      <ul className="list-disc space-y-1 pl-5">
        <li>Zugangsdaten geheim halten; wer sie kennt, handelt in deinem Namen.</li>
        <li>Nur Waren anbieten, deren Verkauf erlaubt ist, und die Rechte Dritter achten.</li>
        <li>
          Die Pflichtangaben deines Shops (Impressum, AGB, Widerruf, Datenschutz) richtig und
          aktuell halten – wawisys stellt Vorlagen und Felder bereit, prüft sie aber nicht.
        </li>
        <li>wawisys nicht nutzen, um Grenzen zu umgehen oder Daten anderer Händler abzurufen.</li>
      </ul>
      <p>
        Hinweise auf rechtswidrige Inhalte oder Waren in einem Shop nehmen wir unter{" "}
        <a href={`mailto:${BETREIBER.abuse}`} className={LINK}>
          {BETREIBER.abuse}
        </a>{" "}
        entgegen (Art. 16 Digital Services Act). Wir prüfen jeden Hinweis und können betroffene
        Inhalte oder den Shop sperren – in der Regel nach einer Aufforderung zur Abhilfe, bei
        schweren Verstößen sofort. Über eine Sperre informieren wir dich mit Begründung.
      </p>

      <h2>7. Daten</h2>
      <p>
        Deine Daten gehören dir. Kunden exportierst du jederzeit als CSV, alles Weitere über die
        API. Personenbezogene Daten deiner Kunden verarbeiten wir in deinem Auftrag (Art. 28 DSGVO).
        Die Einzelheiten regelt der{" "}
        <Link href="/avv" className={LINK}>
          Auftragsverarbeitungsvertrag (AVV)
        </Link>
        ; er ist Bestandteil dieser Bedingungen. Wir nutzen deine Daten und die deiner Kunden nicht
        für eigene Zwecke, nicht für Werbung und nicht zum Training von KI-Modellen. Wie wir mit
        Daten umgehen, beschreibt die{" "}
        <Link href="/datenschutz" className={LINK}>
          Datenschutzerklärung
        </Link>
        .
      </p>

      <h2>8. Verfügbarkeit</h2>
      <p>
        Wir betreiben wawisys mit der Sorgfalt eines ordentlichen Kaufmanns, sagen aber keine
        bestimmte Verfügbarkeit zu. Wartungen kündigen wir nach Möglichkeit vorher an. Stellen wir
        den Dienst ein, geschieht das mit mindestens drei Monaten Vorankündigung und einer
        Möglichkeit, deine Daten zu exportieren.
      </p>

      <h2>9. Haftung</h2>
      <p>
        Wir haften unbeschränkt bei Vorsatz und grober Fahrlässigkeit sowie für Schäden aus der
        Verletzung des Lebens, des Körpers oder der Gesundheit. Bei einfacher Fahrlässigkeit haften
        wir nur für die Verletzung wesentlicher Pflichten, deren Erfüllung die ordnungsgemäße
        Nutzung überhaupt erst ermöglicht, und begrenzt auf den vorhersehbaren, vertragstypischen
        Schaden. Die Haftung nach dem Produkthaftungsgesetz bleibt unberührt.
      </p>

      <h2>10. Änderungen dieser Bedingungen</h2>
      <p>
        Wesentliche Änderungen kündigen wir Inhabern per E-Mail mindestens sechs Wochen vorher an.
        Widersprichst du nicht bis zum Inkrafttreten, gelten die neuen Bedingungen; auf diese Folge
        weisen wir in der Ankündigung hin. Bei Widerspruch kannst du zum Inkrafttreten kündigen.
      </p>

      <h2>11. Schlussbestimmungen</h2>
      <p>
        Es gilt deutsches Recht unter Ausschluss des UN-Kaufrechts. Gerichtsstand ist Hamburg.
        Sollte eine Bestimmung unwirksam sein, bleiben die übrigen wirksam.
      </p>
      <p className="text-sm">Stand: {versionLabel(LEGAL_VERSIONS.terms)}</p>
    </LegalPage>
  );
}
