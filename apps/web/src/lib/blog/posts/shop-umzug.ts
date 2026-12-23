import type { BlogPost } from "../types";

export default {
  slug: "shop-umzug",
  title:
    "Shop-Umzug zu wawisys: von Shopify, WooCommerce, Shopware, plentyONE, weclapp und Billbee",
  seoTitle: "Shop-Umzug: von Shopify, WooCommerce & Co. zu wawisys",
  description:
    "Shop-Umzug ohne Datenverlust: Artikel, Kunden, Seiten, Blog und Design aus Shopify, WooCommerce, Shopware oder einer Warenwirtschaft übernehmen – mit Probelauf.",
  date: "2026-12-06",
  kind: "Anleitung",
  keywords: [
    "Shop-Umzug",
    "Shopify Alternative",
    "WooCommerce umziehen",
    "Shopware Umzug",
    "Weiterleitungen",
  ],
  answer:
    "Für einen Shop-Umzug zu wawisys verbindest du dein altes System mit einem reinen Lesezugang, prüfst im Probelauf, was übernommen wird, und startest dann den Import. Shopify, WooCommerce, Shopware 6, plentyONE, weclapp und Billbee gehen per Schnittstelle, alles andere per CSV. Alte Adressen werden weitergeleitet, damit Suchmaschinen-Platzierungen erhalten bleiben.",
  body: `
    Der größte Schritt beim Wechsel des Shopsystems ist der Shop-Umzug. wawisys holt die Daten direkt aus dem alten System – und ändert dort nichts, denn der Zugang ist nur lesend. So läuft der alte Shop weiter, bis der neue fertig ist.

    ## Aus welchen Systemen kann ich umziehen?

    - **Online-Shops:** Shopify, WooCommerce und Shopware 6 – mit Artikeln, Kunden, Seiten, Blog und Design.
    - **Warenwirtschaften:** plentyONE, weclapp und Billbee – mit Artikeln, Bestand und Kunden. Aus weclapp und plentyONE kommen auf Wunsch auch [alte Aufträge und Rechnungen als Archiv](/blog/alte-rechnungen-uebernehmen).
    - **Alles andere:** per CSV- oder Excel-Datei mit Spaltenzuordnung.

    ## Wie läuft der Shop-Umzug ab?

    1. Unter Einstellungen → „Umzug (Shops und Warenwirtschaften)“ die Quelle wählen – oder den **Umzugs-Assistenten** starten.
    2. Im alten System einen Zugang nur mit Leserechten anlegen. Die Seite erklärt für jede Quelle, wo du ihn bekommst.
    3. Den Zugang eintragen und „Verbinden“ tippen.
    4. Standard-Steuersatz und „Kunden übernehmen“ festlegen.
    5. Erst „Probelauf“, dann „Import starten“ tippen.
    6. Am Umzugstag „Erneut abgleichen“ und danach deine [eigene Domain verbinden](/blog/eigene-domain).

    ## Was macht der Umzugs-Assistent?

    Er führt Schritt für Schritt vom alten System bis zur Eröffnung: verbinden, Probelauf, Design, Import, Vorschau, Abgleich am Umzugstag, Domain und Eröffnung. Der Stand bleibt gespeichert, „Fortsetzen“ führt zum nächsten offenen Schritt. [Claude](/blog/claude-verbinden) sieht den Stand ebenfalls und kann Probelauf und Import anstoßen.

    ## Bleiben meine Google-Platzierungen erhalten?

    Dafür sorgen Weiterleitungen: Alte Adressen von Artikeln, Kategorien, Seiten und Blogbeiträgen leiten auf die neuen weiter. Seiten liegen in wawisys außerdem direkt hinter der Domain – mehr dazu unter [Inhaltsseiten und Weiterleitungen](/blog/inhaltsseiten-und-weiterleitungen).

    ## Was sollte ich wissen?

    - Der Import ist wiederholbar: Gleiche SKU wird aktualisiert, nichts doppelt angelegt. Kunden mit gleicher E-Mail bleiben unverändert.
    - Stücklisten und Bundles aus weclapp, plentyONE und Billbee werden [Sets](/blog/sets-und-stuecklisten).
    - Billbee kennt keine Varianten: Jede SKU wird ein eigener Artikel.
    - Das bisherige Design übernehmen gibt es ab dem Tarif Shop.
    - Große Kataloge brauchen Zeit: plentyONE erlaubt 200 Abrufe je Minute, Billbee 2 je Sekunde.
    - Laufende Kundenabos ziehen getrennt um – siehe [Abos verkaufen](/blog/abos-verkaufen).
  `,
  faq: [
    {
      q: "Ändert der Umzug etwas in meinem alten Shop?",
      a: "Nein. wawisys nutzt einen Zugang nur mit Leserechten und ändert im alten System nichts. Der alte Shop läuft weiter, bis du umstellst.",
    },
    {
      q: "Kann ich den Import mehrmals laufen lassen?",
      a: "Ja. Gleiche SKU wird aktualisiert statt doppelt angelegt, Kunden mit gleicher E-Mail bleiben unverändert. Am Umzugstag holt „Erneut abgleichen“ die neuesten Daten.",
    },
    {
      q: "Gehen beim Shop-Umzug Google-Platzierungen verloren?",
      a: "wawisys leitet die alten Adressen auf die neuen weiter, damit Suchmaschinen die Seiten wiederfinden und Platzierungen möglichst erhalten bleiben.",
    },
  ],
  related: ["inhaltsseiten-und-weiterleitungen", "alte-rechnungen-uebernehmen", "eigene-domain"],
} satisfies BlogPost;
