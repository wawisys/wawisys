import type { BlogPost } from "../types";

export default {
  slug: "produktbewertungen",
  title: "Produktbewertungen im Shop: echt, geprüft und rechtssicher",
  description:
    "Produktbewertungen mit Sternen, Text und Fotos: „Verifizierter Kauf“, Prüfung vorab, öffentliche Antworten, eigene Fragen und Import aus Judge.me.",
  date: "2026-12-15",
  kind: "Anleitung",
  keywords: [
    "Produktbewertungen",
    "Kundenbewertungen Shop",
    "verifizierter Kauf",
    "Bewertungen importieren",
    "Judge.me Alternative",
  ],
  answer:
    "Mit Produktbewertungen in wawisys bewerten Kunden Artikel mit Sternen, Text und Fotos und bestätigen per Mail. Wer den Artikel gekauft hat, bekommt „Verifizierter Kauf“. Du entscheidest, ob Bewertungen sofort oder nach Prüfung erscheinen, antwortest öffentlich und übernimmst bestehende Bewertungen aus Judge.me, Shopify Product Reviews oder WooCommerce.",
  body: `
    Produktbewertungen überzeugen neue Kunden – aber nur, wenn sie echt sind. Darum sind die Regeln in wawisys eingebaut, statt sie einer Zusatz-App zu überlassen.

    ## Wie schalte ich Produktbewertungen ein?

    1. Unter Einstellungen → „Bewertungen“ „Bewertungen im Shop zeigen und annehmen“ anhaken.
    2. „Wer darf bewerten?“ wählen: „Nur Käufer des Artikels“ oder „Alle mit bestätigter E-Mail“.
    3. Bei „Veröffentlichen“ sofort oder erst nach deiner Prüfung wählen und speichern.

    Kunden tippen auf der Produktseite „Bewertung schreiben“ und bestätigen per Mail; erst dann erscheint die Bewertung.

    ## Was darf ich verbergen?

    Nur aus sachlichen Gründen: Beleidigung, Werbung, persönliche Daten oder kein Bezug zum Artikel – nie wegen der Sterne. Das verlangt das Wettbewerbsrecht. Texte mit Schimpfwörtern oder Links landen immer erst in der Prüfung, und den Hinweis „So prüfen wir Bewertungen“ zeigt der Shop automatisch passend zu deinen Einstellungen.

    ## Wie bekomme ich mehr Bewertungen?

    - „Nach dem Versand per Mail um eine Bewertung bitten“ fragt Kunden, die in der Kasse zugestimmt haben – mit höchstens einer Erinnerung.
    - Ein Dankeschön-[Rabattcode](/blog/rabattcodes) geht an jeden Kunden nach der Bewertung, unabhängig von den Sternen. Solche Bewertungen tragen „Mit Dankeschön bewertet“.

    ## Welche Funktionen gibt es noch?

    - **Öffentlich antworten**, auf Wunsch mit Mail an den Kunden.
    - **Eigene Fragen**, z. B. „Wie fällt die Größe aus?“ – als Auswahl, Skala oder Text; nach Auswahl-Antworten filtern Kunden im Shop.
    - **Melden:** Kunden melden Bewertungen, du entscheidest mit Begründung.
    - **Hinweise per Mail:** 1 bis 3 Sterne sofort, alle anderen gesammelt um 18 Uhr.

    ## Kann ich vorhandene Bewertungen übernehmen?

    Ja. Unter „Import und Export“ lädst du den CSV-Export aus Judge.me, Shopify Product Reviews oder WooCommerce hoch. Datum, Antworten und Fotos ziehen mit, im Shop steht „Übernommen von …“. Mehr zum Wechsel steht unter [Shop-Umzug](/blog/shop-umzug).
  `,
  faq: [
    {
      q: "Wann steht „Verifizierter Kauf“ an einer Bewertung?",
      a: "Wenn der Kunde den Artikel unter derselben E-Mail-Adresse bezahlt gekauft hat.",
    },
    {
      q: "Darf ich schlechte Bewertungen löschen?",
      a: "Nicht wegen der Sterne. Verbergen ist nur aus sachlichen Gründen wie Beleidigung, Werbung, persönlichen Daten oder fehlendem Bezug erlaubt.",
    },
    {
      q: "Kann ich Produktbewertungen aus Judge.me übernehmen?",
      a: "Ja. Der CSV-Export aus Judge.me, Shopify Product Reviews oder WooCommerce lässt sich mit Datum, Antworten und Fotos importieren, ohne Doppelte anzulegen.",
    },
  ],
  related: ["bewertungen-in-google-shopping", "shopbewertungen", "rabattcodes", "seiten-baukasten"],
} satisfies BlogPost;
