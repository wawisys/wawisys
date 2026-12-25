import type { BlogPost } from "../types";

export default {
  slug: "shopbewertungen",
  title: "Shopbewertungen, Kundenfragen und die Seite „Alle Bewertungen“",
  seoTitle: "Shopbewertungen und Kundenfragen – mit wawisys",
  description:
    "Shopbewertungen für Service und Versand, Kundenfragen mit deiner Antwort beim Artikel und eine Seite mit allen Bewertungen – eingebaut und kostenlos in wawisys.",
  date: "2026-12-25",
  kind: "Neu",
  keywords: [
    "Shopbewertungen",
    "Kundenfragen Onlineshop",
    "Fragen und Antworten Produktseite",
    "Alle Bewertungen Seite",
    "Händlerbewertung",
  ],
  answer:
    "Mit Shopbewertungen bewerten Kunden in wawisys deinen Shop insgesamt – Service und Versand – mit Sternen und Text, freiwillig in der Bitte um Bewertung oder direkt im Shop. Auf der Produktseite stellen Kunden Fragen, die du im Admin beantwortest; mit Antwort erscheinen sie beim Artikel. Eine Seite „Alle Bewertungen“ zeigt alles zusammen, mit Filter nach Sternen und Artikel.",
  body: `
    Deine [Produktbewertungen](/blog/produktbewertungen) sagen, wie gut ein Artikel ist. Wie schnell du lieferst und wie du dich kümmerst, sagen sie nicht. Dafür gibt es jetzt Shopbewertungen, dazu Kundenfragen und eine Seite, auf der alle Bewertungen stehen.

    ## Wie sammle ich Shopbewertungen?

    Shopbewertungen kommen an drei Stellen herein:

    1. **Bitte um Bewertung:** Unter den Artikeln der Bestellung steht ein freiwilliger Block „Wie war dein Einkauf?“. Die Mail weist darauf hin.
    2. **Produktseite:** Der Bewertungsbereich hat jetzt die Reiter „Bewertungen · Shop · Fragen“. Im Reiter „Shop“ steht „Shop bewerten“.
    3. **Seite „Bewertungen“:** im Reiter „Shop“.

    Es gelten deine Einstellungen unter Einstellungen → Bewertungen. Steht „Wer darf bewerten?“ auf „Nur Käufer“, braucht es eine bezahlte Bestellung unter der E-Mail-Adresse. Wer bestellt hat, bekommt „Verifizierter Kauf“. Je Adresse gibt es eine Shopbewertung; eine neue ersetzt die alte. Shopbewertungen haben keine Fotos und keinen Dankeschön-Code.

    Im Admin findest du sie unter „Bewertungen“ mit dem Filter Art → „Shopbewertungen“. Freigeben, verbergen, melden und öffentlich antworten geht wie bei Produktbewertungen.

    ## Wie beantworte ich Kundenfragen?

    Im Reiter „Fragen“ tippen Kunden auf „Frage stellen“ und bestätigen ihre Frage per Mail. Danach bekommst du einen Hinweis. Unter „Bewertungen“ → „Kundenfragen“ stehen die offenen Fragen oben. Du schreibst deine Antwort und tippst auf „Antworten“. Die Person bekommt die Antwort per Mail, und die Frage erscheint mit Antwort beim Artikel.

    Unbeantwortete Fragen sind im Shop nie zu sehen. Fragen mit Werbung oder ohne Bezug zum Artikel verbirgst du mit Grund. Fragen mit Links markiert wawisys für dich.

    ## Was zeigt die Seite „Alle Bewertungen“?

    Unter \`/bewertungen\` stehen alle Bewertungen deines Shops: im Reiter „Artikel“ mit Durchschnitt, Verteilung, Filter nach Sternen und Artikel, im Reiter „Shop“ alle Shopbewertungen. Darunter steht der Hinweis „So prüfen wir Bewertungen“. Ins Menü kommt die Seite über „Menü“ → „Eintrag hinzufügen“ → „Alle Bewertungen“. Der Abschnitt „Bewertungen“ aus dem [Seiten-Baukasten](/blog/seiten-baukasten) und das Bewertungs-Siegel verlinken jetzt auf diese Seite.

    In Google erscheinen Shopbewertungen nicht als Sterne, denn Google zeigt Sterne in den Suchergebnissen nur für Produktbewertungen. Für [Bewertungen in Google Shopping](/blog/bewertungen-in-google-shopping) zählen weiter die Bewertungen der Artikel.

    Die REST-API liefert Shopbewertungen mit \`type=shop\`. Zwei neue Webhooks melden „Neue Kundenfrage“ und „Kundenfrage beantwortet“. Hast du [Claude verbunden](/blog/claude-verbinden), liest Claude die offenen Fragen und beantwortet sie, nachdem du dem Text zugestimmt hast.
  `,
  faq: [
    {
      q: "Wer darf Shopbewertungen abgeben?",
      a: "Das richtet sich nach deiner Einstellung: nur Kunden mit einer bezahlten Bestellung unter der E-Mail-Adresse oder jede Person mit bestätigter E-Mail. Shopbewertungen von Kunden tragen „Verifizierter Kauf“.",
    },
    {
      q: "Erscheinen Kundenfragen sofort im Shop?",
      a: "Nein. Eine Frage erscheint erst, wenn du sie beantwortet hast. Bis dahin sieht nur der Admin sie.",
    },
    {
      q: "Bekommen Shopbewertungen Sterne in Google?",
      a: "Nein. Google zeigt Sterne in den Suchergebnissen nur für Produktbewertungen. Shopbewertungen stehen auf deiner Seite „Bewertungen“ und auf den Produktseiten.",
    },
  ],
  related: ["produktbewertungen", "bewertungen-in-google-shopping", "seiten-baukasten"],
} satisfies BlogPost;
