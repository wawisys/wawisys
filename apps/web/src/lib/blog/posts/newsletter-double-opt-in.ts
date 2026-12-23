import type { BlogPost } from "../types";

export default {
  slug: "newsletter-double-opt-in",
  title: "Newsletter mit Double-Opt-in: Anmeldung und Versand direkt aus dem Shop",
  seoTitle: "Newsletter mit Double-Opt-in direkt aus dem Shop",
  description:
    "Newsletter rechtssicher aufbauen: Anmeldung mit Double-Opt-in im Shop, Nachweis jeder Einwilligung, Export und Versand direkt aus wawisys – ohne Extra-Tool.",
  date: "2026-12-11",
  kind: "Neu",
  keywords: [
    "Double-Opt-in",
    "Newsletter mit Double-Opt-in",
    "Newsletter Shop",
    "E-Mail-Marketing",
    "Einwilligung Newsletter",
    "DSGVO Newsletter",
  ],
  answer:
    "wawisys bringt einen Newsletter mit Double-Opt-in mit: Kunden melden sich im Shop an und bestätigen per Mail, erst dann stehen sie in der Liste. wawisys speichert Zeitpunkt, IP-Adresse und Einwilligungstext als Nachweis. Newsletter verschickst du direkt aus wawisys mit Testmail, Abmeldelink und Firmenangaben – oder du exportierst die Adressen als CSV.",
  body: `
    Eine eigene Mailingliste gehört dir – anders als Follower in sozialen Netzwerken. Damit sie rechtlich sauber wächst, gilt in Deutschland das Double-Opt-in: Erst die Bestätigung per Mail macht aus einer Eingabe eine Einwilligung.

    ## Wie funktioniert das Double-Opt-in im Shop?

    1. Im [Seiten-Baukasten](/blog/seiten-baukasten) den Abschnitt „Newsletter“ auf der Startseite oder im Fußbereich einfügen und veröffentlichen.
    2. Wer sich anmeldet, bekommt eine Mail mit dem Knopf „Anmeldung bestätigen“.
    3. Erst danach steht die Adresse unter „Kunden“ → „Newsletter“ als „Angemeldet“.
    4. Den „Baustein für deine Datenschutzerklärung“ in deine Rechtstexte übernehmen.

    ## Was wird als Nachweis gespeichert?

    Zu jeder Anmeldung speichert wawisys Zeitpunkt, IP-Adresse und den Einwilligungstext. Unbestätigte Anmeldungen verschwinden nach 30 Tagen von selbst. Abgemeldete bleiben als Nachweis in der Liste – ihnen schreibst du keinen Newsletter mehr.

    ## Wie verschicke ich einen Newsletter?

    1. Unter „Newsletter versenden“ Betreff, Text und Knopf schreiben.
    2. „Speichern und Testmail an mich“ tippen und die Mail prüfen.
    3. Bestätigen und „Jetzt senden“ – der Versand läuft im Hintergrund, „Versand stoppen“ beendet ihn.

    Jede Mail hat unten deine Firmenangaben und einen Abmelde-Link; Postfächer wie Gmail zeigen zusätzlich „Abbestellen“ an. Öffnungen und Klicks zählt wawisys bewusst nicht.

    ## Kann ich ein anderes Werkzeug nutzen?

    Ja. „Angemeldete exportieren“ lädt eine CSV mit allen bestätigten Adressen, z. B. für dein Versandwerkzeug.

    ## Tipp: Rabattcode als Dankeschön

    Ein [Rabattcode](/blog/rabattcodes) im Newsletter lässt sich als Link teilen: Hängst du „?rabatt=CODE“ an die Shop-Adresse, liegt der Code schon im Warenkorb.
  `,
  faq: [
    {
      q: "Was ist Double-Opt-in?",
      a: "Beim Double-Opt-in bestätigt jemand die Newsletter-Anmeldung über einen Link in einer Mail. Erst dann gilt die Einwilligung und die Adresse kommt in die Liste.",
    },
    {
      q: "Zählt wawisys Öffnungen und Klicks?",
      a: "Nein. wawisys verschickt Newsletter ohne Öffnungs- und Klickzählung.",
    },
    {
      q: "Was passiert mit unbestätigten Anmeldungen?",
      a: "Unbestätigte Anmeldungen werden nach 30 Tagen automatisch gelöscht.",
    },
  ],
  related: ["rabattcodes", "seiten-baukasten", "cookie-banner"],
} satisfies BlogPost;
