import type { Metadata } from "next";
import Link from "next/link";
import { LegalPage } from "@/components/legal-page";
import { APP_URL, BETREIBER } from "@/lib/site";
import { trackingSettings } from "@/lib/tracking-env";

export const metadata: Metadata = {
  title: "Datenschutz",
  alternates: { canonical: "/datenschutz" },
};

const LINK = "text-brand-text underline underline-offset-2";

/*
 * Datenschutzerklärung der Marketing-Seite wawisys.com. Formulierungen aus wanalyse übernommen,
 * soweit sie hier zutreffen: Die Seite ist statisch, setzt keine Cookies, misst nichts und lädt
 * nichts von Dritten (Schriften per next/font, ENTSCHEIDUNGEN.md, Punkt 30).
 *
 * Zugriffsprotokolle laut Auskunft von mittwald an Len (26.10.2026): 60 Tage, nicht änderbar;
 * IP-Adressen nur gekürzt (letzte Stellen entfernt, IPv6 entsprechend). Fehlerprotokolle 7 Tage.
 *
 * 27.10.2026 (Len): Betreiber Studio Luy UG; ergänzt um den Hinweis für Kunden der Shops, die
 * Verarbeitung in app.wawisys.com und den Verweis auf AVV und Unterauftragsverarbeiter. ENTWURF
 * dieser Ergänzungen – vor Livegang anwaltlich prüfen lassen (LEGAL_TODO.md). Wird Tracking
 * eingeschaltet (MATOMO_URL, GOOGLE_ADS_ID, zur Laufzeit), erscheinen die Abschnitte dazu (lib/tracking.ts).
 */
export default function Datenschutz() {
  // Abschnitte zu Matomo und Google Ads nur, wenn sie eingeschaltet sind (Umgebung zur Laufzeit)
  const tracking = trackingSettings();
  return (
    <LegalPage title="Datenschutz">
      <aside className="rounded-card border border-border bg-surface p-4 text-text">
        <p className="font-semibold">Du kaufst in einem Shop, der mit wawisys läuft?</p>
        <p className="mt-1 text-muted">
          Dann ist der jeweilige Händler für deine Daten verantwortlich – seine Kontaktdaten und
          seine Datenschutzerklärung stehen im Shop. wawisys verarbeitet diese Daten nur in seinem
          Auftrag (
          <Link href="/avv" className={LINK}>
            Auftragsverarbeitung
          </Link>
          ). Bitte wende dich mit Fragen und Anträgen zu deinen Daten an den Händler; schreibst du
          uns, leiten wir dein Anliegen an ihn weiter.
        </p>
      </aside>

      <h2>Verantwortlich</h2>
      <p>
        {BETREIBER.name}, {BETREIBER.anschrift.join(", ")}, vertreten durch den Geschäftsführer{" "}
        {BETREIBER.geschaeftsfuehrer}. Ansprechpartner für alle Fragen zum Datenschutz ist{" "}
        {BETREIBER.geschaeftsfuehrer}, erreichbar unter{" "}
        <a href={`mailto:${BETREIBER.kontakt}`} className={LINK}>
          {BETREIBER.kontakt}
        </a>
        . Einen Datenschutzbeauftragten haben wir nicht benannt, weil wir dazu nicht verpflichtet
        sind. Die vollständigen Angaben stehen im{" "}
        <Link href="/impressum" className={LINK}>
          Impressum
        </Link>
        .
      </p>

      <h2>Beim Besuch dieser Website</h2>
      {tracking.matomo || tracking.adsId ? (
        <>
          <p>
            Die Schriftarten liefert unser eigener Server aus. Analyse und Werbung setzen wir nur
            ein, wenn du im Cookie-Banner einwilligst (§ 25 Abs. 1 TDDDG, Art. 6 Abs. 1 lit. a
            DSGVO). Deine Auswahl speichern wir in einem Cookie (wws_site_consent, 12 Monate); das
            ist technisch notwendig (§ 25 Abs. 2 Nr. 2 TDDDG). Du kannst die Einwilligung jederzeit
            über „Cookie-Einstellungen“ unten auf jeder Seite widerrufen – so einfach, wie du sie
            gegeben hast; die Verarbeitung bis dahin bleibt rechtmäßig.
          </p>
          {tracking.matomo ? (
            <>
              <h2>Statistik mit Matomo</h2>
              <p>
                Mit deiner Einwilligung zählt Matomo deine Besuche: aufgerufene Seiten, Zeitpunkt,
                verweisende Seite, Browser, Gerät und die gekürzte IP-Adresse. Matomo betreiben wir
                selbst ({new URL(tracking.matomo.url).host}); die Daten gehen an niemanden weiter.
                Matomo setzt die Cookies _pk_id (13 Monate) und _pk_ses (30 Minuten). Die Rohdaten
                löschen wir nach 13 Monaten.
              </p>
            </>
          ) : null}
          {tracking.adsId ? (
            <>
              <h2>Werbung mit Google Ads</h2>
              <p>
                Mit deiner Einwilligung nutzen wir Google Ads von Google Ireland Limited, Gordon
                House, Barrow Street, Dublin 4, Irland: Wir messen, ob eine Registrierung aus einer
                unserer Anzeigen kommt (Conversion-Messung), und zeigen Besuchern dieser Seite
                später wieder Anzeigen von wawisys (Remarketing). Dafür setzt Google Cookies (z. B.
                _gcl_*, IDE) mit einer Laufzeit von bis zu 13 Monaten und verarbeitet deine
                IP-Adresse und Gerätekennungen. Ohne Einwilligung lädt der Google-Tag nicht (Google
                Consent Mode v2, alles standardmäßig abgelehnt).
              </p>
              <p>
                Google kann Daten an die Google LLC in den USA übermitteln. Grundlage ist der
                Angemessenheitsbeschluss der EU-Kommission zum EU-US Data Privacy Framework, unter
                dem Google LLC zertifiziert ist. Mehr bei Google:{" "}
                <a href="https://policies.google.com/privacy" rel="noreferrer" className={LINK}>
                  Datenschutzerklärung
                </a>{" "}
                und{" "}
                <a href="https://adssettings.google.com" rel="noreferrer" className={LINK}>
                  Anzeigeneinstellungen
                </a>
                .
              </p>
            </>
          ) : null}
        </>
      ) : (
        <p>
          Die Schriftarten liefert unser eigener Server aus – dafür geht keine Anfrage an Google
          oder einen anderen Drittanbieter. Wir setzen keine Cookies, nutzen keinen Analyse-, Werbe-
          oder Trackingdienst und speichern nichts in deinem Browser. Deshalb gibt es auch kein
          Cookie-Banner. Videos von YouTube laden erst, wenn du sie startest (siehe unten).
        </p>
      )}

      <h2 id="youtube">Videos von YouTube</h2>
      <p>
        In einigen Blogbeiträgen und in der Hilfe der Verwaltung zeigen wir Videos von unserem
        YouTube-Kanal. Bis du auf „Video abspielen“ klickst, siehst du nur ein Vorschaubild von
        unserem eigenen Server – es geht keine Anfrage an YouTube. Erst der Klick lädt den Player
        von YouTube im erweiterten Datenschutzmodus (youtube-nocookie.com) der Google Ireland
        Limited, Gordon House, Barrow Street, Dublin 4, Irland. Dabei erhält Google deine
        IP-Adresse, die aufgerufene Seite und Angaben zu Browser und Gerät; beim Abspielen kann
        YouTube Daten in deinem Browser speichern. Grundlage ist deine Einwilligung durch den Klick
        (Art. 6 Abs. 1 lit. a DSGVO, § 25 Abs. 1 TDDDG). Google kann Daten an die Google LLC in den
        USA übermitteln; diese ist unter dem EU-US Data Privacy Framework zertifiziert. Mehr bei
        Google:{" "}
        <a href="https://policies.google.com/privacy" rel="noreferrer" className={LINK}>
          Datenschutzerklärung
        </a>
        .
      </p>

      <h2>Server-Protokolle</h2>
      <p>
        Bei jedem Aufruf von wawisys.com speichert unser Hoster mittwald (Mittwald CM Service GmbH
        &amp; Co. KG, Espelkamp) die gekürzte IP-Adresse (die letzten Stellen entfernt, z. B.
        127.0.0.0 statt 127.0.0.1), Datum und Uhrzeit, die aufgerufene Adresse, den Statuscode, die
        übertragene Datenmenge, die verweisende Seite und die Browserkennung. Wir brauchen das, um
        die Seite auszuliefern, Fehler zu finden und Angriffe abzuwehren. Ausgewertet wird es nur
        bei einer Störung oder einem Verdacht auf Missbrauch. Rechtsgrundlage ist unser berechtigtes
        Interesse an einem sicheren Betrieb (Art. 6 Abs. 1 lit. f DSGVO). Nach 60 Tagen löscht
        mittwald die Protokolle; die Frist lässt sich nicht verkürzen. Die Server stehen in
        Deutschland.
      </p>

      <h2>Wenn du uns schreibst</h2>
      <p>
        Schreibst du an{" "}
        <a href={`mailto:${BETREIBER.kontakt}`} className={LINK}>
          {BETREIBER.kontakt}
        </a>
        , verarbeiten wir deine Adresse und deine Nachricht, um dir zu antworten. Rechtsgrundlage
        ist das Nutzungsverhältnis oder dessen Anbahnung (Art. 6 Abs. 1 lit. b DSGVO), sonst unser
        berechtigtes Interesse, Anfragen zu beantworten (lit. f). Wir löschen die Korrespondenz,
        wenn die Anfrage erledigt ist, außer eine Aufbewahrungspflicht greift (Handelsbriefe: sechs
        Jahre, § 257 HGB).
      </p>

      <h2>Registrierung und Nutzung von wawisys</h2>
      <p>
        Registrierung, Anmeldung und die Warenwirtschaft selbst laufen unter{" "}
        <a href={APP_URL} className={LINK}>
          app.wawisys.com
        </a>
        . Dort verarbeiten wir als Verantwortliche: deinen Namen, deine E-Mail-Adresse und dein
        Passwort (nur als Hash), die Angaben zu deiner Firma, die Mitglieder deines Teams mit ihren
        Rollen sowie, wann du den AGB und dem Auftragsverarbeitungsvertrag in welchem Stand
        zugestimmt hast. Wir schicken dir E-Mails, die zur Nutzung gehören – Anmeldelinks,
        Einladungen ins Team, Hinweise zu deinem Abo. Rechtsgrundlage ist der Vertrag mit dir (Art.
        6 Abs. 1 lit. b DSGVO). Wir speichern diese Daten, bis du dein Konto löschen lässt;
        Abrechnungsdaten länger, wie unten beschrieben.
      </p>
      <p>
        Für die Anmeldung setzen wir ein Cookie, das deine Sitzung hält. Es ist technisch notwendig
        (§ 25 Abs. 2 Nr. 2 TDDDG) und wird nur über verschlüsselte Verbindungen übertragen. Andere
        Cookies, Analyse- oder Werbedienste nutzen wir in app.wawisys.com nicht.
      </p>
      <p>
        Zum Schutz vor Missbrauch zählen wir Anmeldeversuche je E-Mail-Adresse und je IP-Adresse und
        sperren nach zu vielen Versuchen vorübergehend. Diese Zähler liegen nur im Arbeitsspeicher
        und verfallen nach spätestens einer Stunde. Rechtsgrundlage ist unser berechtigtes Interesse
        an einem sicheren Betrieb (Art. 6 Abs. 1 lit. f DSGVO).
      </p>
      <p>
        Verbindest du wawisys mit Claude, mit einer Integration über API-Schlüssel oder Webhooks
        oder startest du einen Umzug aus einem anderen System, übermitteln wir Daten an diese
        Dienste bzw. rufen sie dort ab – nur auf deine Anweisung und mit den Rechten, die du
        festlegst. Für diese Dienste gelten deren eigene Bedingungen.
      </p>

      <h2>Daten in den Shops unserer Händler</h2>
      <p>
        Die Daten, die Kunden in einem Shop eingeben – Bestellungen, Adressen, Widerrufe –
        verarbeiten wir im Auftrag des Händlers nach dem{" "}
        <Link href="/avv" className={LINK}>
          Auftragsverarbeitungsvertrag
        </Link>
        . Verantwortlich ist der Händler. Wer uns dabei als Unterauftragsverarbeiter unterstützt,
        steht unter{" "}
        <Link href="/unterauftragsverarbeiter" className={LINK}>
          Unterauftragsverarbeiter
        </Link>
        ; alle Daten bleiben in Deutschland.
      </p>

      <h2>Tarife und Zahlung über PayPal</h2>
      <p>
        Schließt du als Händler unter app.wawisys.com einen Tarif ab, leiten wir dich zu PayPal
        (PayPal (Europe) S.à r.l. et Cie, S.C.A., 22-24 Boulevard Royal, L-2449 Luxemburg) weiter.
        Dort bestätigst du das Abonnement; deine Zahlungsdaten gibst du nur bei PayPal ein, und
        PayPal verarbeitet sie als eigenständig Verantwortlicher nach seiner eigenen
        Datenschutzerklärung. Wir übermitteln PayPal deine Firmenkennung und den Betrag und erhalten
        zurück: die Kennung des Abonnements, seinen Status und den nächsten Abbuchungstag. Name,
        Adresse oder Kontodaten des Zahlers speichern wir nicht. Rechtsgrundlage ist die Erfüllung
        des Vertrags (Art. 6 Abs. 1 lit. b DSGVO). Abrechnungsdaten bewahren wir so lange auf, wie
        es das Handels- und Steuerrecht verlangt (bis zu zehn Jahre, § 147 AO, § 257 HGB).
      </p>

      <h2>Deine Rechte</h2>
      <p>
        Du hast das Recht auf Auskunft, Berichtigung, Löschung, Einschränkung der Verarbeitung,
        Datenübertragbarkeit und Widerspruch. Schreib uns dafür an die Adresse im Impressum.
        Außerdem kannst du dich bei einer Datenschutz-Aufsichtsbehörde beschweren. Zuständig ist der{" "}
        <a href={BETREIBER.aufsicht.url} rel="noreferrer" className={LINK}>
          Hamburgische Beauftragte für Datenschutz und Informationsfreiheit
        </a>
        .
      </p>
      <p>
        Verarbeiten wir Daten auf Grundlage unseres berechtigten Interesses (Art. 6 Abs. 1 lit. f
        DSGVO), kannst du dem jederzeit aus Gründen widersprechen, die sich aus deiner besonderen
        Situation ergeben (Art. 21 DSGVO). Eine automatisierte Entscheidung im Einzelfall (Art. 22
        DSGVO) findet nicht statt.
      </p>
      <p className="text-sm">Stand: 28. Dezember 2026</p>
    </LegalPage>
  );
}
