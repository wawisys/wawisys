import type { BlogPost } from "../types";

export default {
  slug: "eigene-domain",
  title: "Eigene Domain für den Online-Shop verbinden",
  description:
    "Eigene Domain mit dem Online-Shop verbinden: drei DNS-Einträge anlegen, wawisys prüft alle 5 Minuten und holt das SSL-Zertifikat automatisch – in jedem Tarif.",
  date: "2026-12-19",
  kind: "Anleitung",
  keywords: [
    "eigene Domain",
    "Domain verbinden",
    "DNS A-Eintrag",
    "SSL-Zertifikat Shop",
    "Shop-Domain",
  ],
  answer:
    "Eine eigene Domain verbindest du unter Einstellungen → „Domains“: Domain eintragen, beim Domain-Anbieter einen A-Eintrag und zwei TXT-Einträge anlegen und warten. wawisys prüft alle 5 Minuten und holt danach das SSL-Zertifikat automatisch. Die eigene Domain ist in jedem Tarif enthalten, und der Shop bleibt immer auch unter seiner wawisys-Adresse erreichbar.",
  body: `
    Jeder Shop startet unter deinname.wawisys.com. Mit eigener Domain wirkt er professioneller, und Kunden merken sich die Adresse leichter.

    ## Wie verbinde ich meine Domain?

    1. Unter Einstellungen → „Domains“ bei „Domain“ z. B. deine-firma.de eintragen und „Domain verbinden“ tippen.
    2. Bei deinem Domain-Anbieter die drei angezeigten Einträge anlegen: einen A-Eintrag und zwei TXT-Einträge.
    3. Warten oder „Jetzt prüfen“ tippen – geprüft wird alle 5 Minuten, danach folgt das Zertifikat.
    4. Ist die Domain aktiv, „Als Hauptadresse“ tippen. Die anderen Adressen leiten dann dorthin weiter.

    ## Was muss ich beim DNS beachten?

    - Keinen CNAME verwenden.
    - Einen vorhandenen AAAA-Eintrag für den Namen entfernen.
    - Bei deine-firma.de kommt www automatisch dazu.

    Ohne Nachweis wird der Eintrag nach 24 Stunden entfernt. Höchstens 5 Domains je Shop sind möglich.

    ## Wann stelle ich beim Umzug die Domain um?

    Ganz am Ende: Nach dem letzten Abgleich am Umzugstag verbindest du die Domain, und die alten Adressen leiten auf die neuen weiter – siehe [Shop-Umzug zu wawisys](/blog/umzug-zu-wawisys) und [Weiterleitungen](/blog/inhaltsseiten-und-weiterleitungen).

    ## Kostet die eigene Domain extra?

    Nein, die Verbindung ist in jedem Tarif enthalten. Die Domain selbst mietest du bei einem Anbieter deiner Wahl. Was sonst vor dem Livegang fehlt, zeigt die [Prüfliste zur Eröffnung](/blog/shop-eroeffnen).
  `,
  faq: [
    {
      q: "Welche DNS-Einträge brauche ich für wawisys?",
      a: "Einen A-Eintrag und zwei TXT-Einträge, die wawisys unter Einstellungen → „Domains“ anzeigt. Einen CNAME bitte nicht verwenden.",
    },
    {
      q: "Muss ich ein SSL-Zertifikat kaufen?",
      a: "Nein. wawisys holt das Zertifikat automatisch, sobald die Domain geprüft ist.",
    },
    {
      q: "Ist die eigene Domain in jedem Tarif enthalten?",
      a: "Ja, eine eigene Domain lässt sich in jedem Tarif verbinden, bis zu 5 Domains je Shop.",
    },
  ],
  related: ["umzug-zu-wawisys", "shop-eroeffnen", "inhaltsseiten-und-weiterleitungen"],
} satisfies BlogPost;
