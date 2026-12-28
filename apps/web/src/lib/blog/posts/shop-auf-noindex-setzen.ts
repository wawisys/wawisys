import type { BlogPost } from "../types";

export default {
  slug: "shop-auf-noindex-setzen",
  title: "Shop auf noindex setzen: öffnen, ohne bei Google zu stehen",
  seoTitle: "Shop auf noindex setzen, bis alles fertig ist",
  description:
    "Shop auf noindex setzen und trotzdem schon verkaufen: So bleiben in wawisys alle Seiten, Artikel und Kategorien aus Google, bis dein Sortiment vollständig ist.",
  date: "2026-12-28",
  kind: "Anleitung",
  keywords: ["Shop auf noindex", "noindex Online-Shop", "Shop nicht bei Google anzeigen"],
  answer:
    "Einen Shop auf noindex setzt du in wawisys unter Einstellungen → „Shop eröffnen“ mit „Aufnahme ausschalten (noindex)“. Danach tragen alle Seiten, Artikel und Kategorien den Hinweis noindex, auch wenn der Shop geöffnet ist. Kunden mit dem Link können normal bestellen. Mit „Aufnahme einschalten“ gibst du den Shop später für Suchmaschinen frei.",
  body: `
    Ein neuer Shop ist selten am ersten Tag vollständig. Trotzdem willst du ihn vielleicht schon öffnen, um echte Bestellungen von Bekannten oder Stammkunden anzunehmen. Dafür gibt es jetzt einen eigenen Schalter.

    ## Wie setze ich meinen Shop auf noindex?

    1. Einstellungen → „Shop eröffnen“ öffnen.
    2. Unter „Suchmaschinen“ auf „Aufnahme ausschalten (noindex)“ tippen.
    3. Den Shop wie gewohnt [eröffnen](/blog/shop-eroeffnen).

    Damit steht der ganze Shop auf noindex: Startseite, Artikel, Kategorien, Inhaltsseiten und Blog. Bedienen darf ihn nur der Inhaber.

    ## Warum sperrt die robots.txt den Shop dann nicht?

    Weil Suchmaschinen eine Seite lesen müssen, um das noindex zu sehen. Sperrt die robots.txt das Lesen, kann die Adresse trotzdem in den Ergebnissen auftauchen, wenn andere Seiten darauf verlinken. Deshalb bleibt das Lesen erlaubt, nur der Hinweis auf die Sitemap entfällt.

    ## Wann schalte ich die Aufnahme ein?

    Sobald Artikel, Texte und Rechtsseiten stehen und deine [eigene Domain](/blog/eigene-domain) verbunden ist. Bis neue Seiten in den Suchergebnissen erscheinen, vergeht danach erfahrungsgemäß etwas Zeit – plane sie vor einer Aktion ein.
  `,
  faq: [
    {
      q: "Können Kunden bestellen, wenn der Shop auf noindex steht?",
      a: "Ja. Der Hinweis richtet sich nur an Suchmaschinen. Wer die Adresse kennt, kann ganz normal einkaufen.",
    },
    {
      q: "Ist ein Shop auf noindex geheim?",
      a: "Nein. Jeder mit dem Link sieht ihn. noindex hält den Shop aus Suchergebnissen heraus, ist aber kein Zugriffsschutz.",
    },
  ],
  related: ["shop-eroeffnen", "eigene-domain"],
} satisfies BlogPost;
