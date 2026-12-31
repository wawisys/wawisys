import type { BlogPost } from "../types";

export default {
  slug: "kontaktformular-im-online-shop",
  title: "Kontaktformular im Online-Shop: Anfragen mit Themenauswahl per Mail bekommen",
  seoTitle: "Kontaktformular im Online-Shop einbauen",
  description:
    "Kontaktformular im Online-Shop: In wawisys fügst du es als Abschnitt auf jeder gestalteten Seite ein. Anfragen kommen per Mail, mit Thema und Antwortadresse.",
  date: "2026-12-31",
  kind: "Neu",
  keywords: [
    "kontaktformular im online-shop",
    "Anfrageformular für Landingpages",
    "Kontaktformular mit Themenauswahl",
  ],
  answer:
    "Ein Kontaktformular im Online-Shop fügst du in wawisys als Abschnitt im Seiten-Baukasten ein, zum Beispiel auf einer Landingpage. Kunden geben Name, E-Mail und Nachricht ein und wählen auf Wunsch ein Thema. Die Anfrage kommt als Mail bei dir an. Mit „Antworten“ schreibst du direkt an den Kunden.",
  body: `
    Nicht alles lässt sich in den Warenkorb legen. Wer ein Gerät nur vorstellt, Einzelstücke anfertigt oder Fragen zu größeren Mengen bekommt, braucht einen kurzen Weg zur Anfrage. Dafür gibt es jetzt das Kontaktformular im Online-Shop als eigenen Abschnitt.

    ## Wie baue ich ein Kontaktformular im Online-Shop ein?

    Öffne „Shop gestalten“ → „Seiten gestalten“, wähle die Seite und füge unter „Text und Bild“ den Abschnitt „Kontaktformular“ hinzu. Überschrift, Text, Knopf und Hintergrund legst du selbst fest. Das Formular passt zu allen Seiten aus dem [Seiten-Baukasten](/blog/seiten-baukasten), also auch zur Startseite und zu Landingpages.

    ## Kann der Kunde ein Thema auswählen?

    Ja. Jeder Block „Thema“ wird zu einem Eintrag im Auswahlfeld, bis zu 20 sind möglich. Das können Modelle sein, Anlässe oder Abteilungen. Das gewählte Thema steht im Betreff der Mail. Ohne Themen entfällt das Auswahlfeld.

    ## Wo kommt die Anfrage an?

    Die Mail geht an die Adresse aus deinem Firmenprofil. Sie enthält Name, E-Mail, Thema, Nachricht und die Seite, von der die Anfrage kommt. „Antworten“ geht an den Kunden. Nach dem Versand entfernt wawisys die Angaben aus der eigenen Datenbank; die Anfrage liegt dann nur noch in deinem Postfach. Fragen zu einem bestimmten Artikel gehören weiter zu den Kundenfragen bei den [Produktbewertungen](/blog/produktbewertungen), denn deren Antworten helfen auch anderen.

    ## Schutz vor Spam

    Ein verstecktes Feld fängt einfache Bots ab, und die Zahl der Anfragen je Stunde ist begrenzt. Ein fremder Captcha-Dienst ist nicht eingebunden.
  `,
  faq: [
    {
      q: "Bekommt der Kunde vom Kontaktformular im Online-Shop eine Bestätigungsmail?",
      a: "Nein. Er sieht nach dem Absenden eine Bestätigung auf der Seite. So kann niemand über das Formular Mails an fremde Adressen auslösen.",
    },
    {
      q: "Muss ich meine Datenschutzerklärung anpassen?",
      a: "Beschreibe dort, dass du Angaben aus dem Kontaktformular zur Beantwortung nutzt. Unter dem Formular steht ein Link zur Datenschutzerklärung. Den genauen Wortlaut klärst du am besten mit deiner Rechtsberatung.",
    },
  ],
  related: ["seiten-baukasten", "produktbewertungen"],
} satisfies BlogPost;
