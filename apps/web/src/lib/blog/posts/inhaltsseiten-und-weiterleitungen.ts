import type { BlogPost } from "../types";

export default {
  slug: "inhaltsseiten-und-weiterleitungen",
  title: "Inhaltsseiten, Blog und Weiterleitungen: SEO-freundliche Adressen im Shop",
  seoTitle: "Inhaltsseiten und Weiterleitungen im Online-Shop",
  description:
    "Inhaltsseiten wie „Über uns“ direkt hinter der Domain, Blog im Shop und Weiterleitungen alter Adressen beim Umzug – so bleibt dein Shop gut auffindbar.",
  date: "2026-12-12",
  kind: "Neu",
  keywords: [
    "Inhaltsseiten",
    "Weiterleitungen",
    "Blog im Online-Shop",
    "SEO Shop-Umzug",
    "sprechende URLs",
  ],
  answer:
    "Inhaltsseiten wie „Über uns“ oder „FAQ“ liegen in wawisys direkt hinter der Domain, z. B. /ueber-uns. Beim Umzug übernimmt wawisys die vollen alten Adressen und leitet sie auf die neuen weiter, damit Suchmaschinen-Platzierungen erhalten bleiben. Seiten und Blogbeiträge erstellst du unter „Content“ und veröffentlichst sie einzeln oder gesammelt.",
  body: `
    Gute Inhalte bringen Besucher über Suchmaschinen – aber nur, wenn die Adressen stimmen. Seit diesem Update liegen Inhaltsseiten direkt hinter der Domain, und beim Umzug ziehen die vollen Adressen mit.

    ## Wo liegen meine Inhaltsseiten?

    Direkt hinter der Domain, z. B. deinshop.de/ueber-uns. Nur Namen, die der Shop selbst braucht – etwa kasse oder impressum –, landen unter /seite/…. Kurze, sprechende Adressen sind für Kunden und Suchmaschinen leichter zu lesen.

    ## Wie lege ich eine Seite oder einen Beitrag an?

    1. Unter „Content“ „Seite anlegen“ oder „Beitrag erstellen“ tippen.
    2. „Titel“ und „Text“ ausfüllen; „So formatierst du“ zeigt Überschriften, fett, Links und Listen.
    3. Bilder bei „Bild hochladen“ einfügen (JPG, PNG oder WebP bis 3 MB).
    4. Videos und Karten mit @youtube(…), @vimeo(…) und @maps(…) einbinden – sie laden erst nach einem Klick, ohne Daten vorher an Dritte zu senden.
    5. „Status“ auf „Veröffentlicht“ stellen und speichern. Unter „Menü“ festlegen, wo die Seite verlinkt ist.

    „Blog“ erscheint im Shop, sobald ein Beitrag online ist. Für aufwendige Seiten gibt es „Mit Abschnitten gestalten“ im [Seiten-Baukasten](/blog/seiten-baukasten).

    ## Was passiert mit den Adressen beim Umzug?

    Seiten und Beiträge aus dem alten Shop kommen als Entwurf nach „Content“ – mit ihren vollen bisherigen Adressen. Alte Adressen, die sich ändern, leiten auf die neuen weiter. Dasselbe gilt, wenn du später eine [Produkt-URL ändern](/blog/produkt-url-aendern) willst. So finden Suchmaschinen und Lesezeichen alles wieder. Den ganzen Ablauf beschreibt [Shop-Umzug zu wawisys](/blog/shop-umzug).

    ## Kann ich viele Seiten auf einmal veröffentlichen?

    Ja. „Alle Entwürfe“ oder einzelne Häkchen wählen und „Veröffentlichen“ tippen. Rechtsseiten aus dem Umzug bleiben bewusst Entwurf – deine Rechtstexte pflegst du unter Rechtstexte, siehe [Online-Shop eröffnen](/blog/shop-eroeffnen). Dasselbe gibt es für Artikel: In der Artikelliste Häkchen setzen und „Aktivieren“ tippen.
  `,
  faq: [
    {
      q: "Werden alte Shop-Adressen beim Umzug weitergeleitet?",
      a: "Ja. wawisys übernimmt die vollen Adressen von Inhaltsseiten und Beiträgen und leitet geänderte alte Adressen auf die neuen weiter.",
    },
    {
      q: "Laden eingebettete YouTube-Videos sofort?",
      a: "Nein. Videos von YouTube und Vimeo sowie Karten laden erst nach einem Klick des Besuchers.",
    },
    {
      q: "Hat jeder wawisys-Shop einen Blog?",
      a: "Ja. „Blog“ erscheint im Shop, sobald ein Beitrag unter „Content“ veröffentlicht ist, und lässt sich im Menü verlinken.",
    },
  ],
  related: ["shop-umzug", "seiten-baukasten", "medienverwaltung"],
} satisfies BlogPost;
