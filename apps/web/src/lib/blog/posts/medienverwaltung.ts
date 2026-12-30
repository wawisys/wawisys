import type { BlogPost } from "../types";

export default {
  slug: "medienverwaltung",
  title: "Medienverwaltung: alle Shop-Bilder an einem Ort",
  description:
    "Neu in wawisys: die Medienverwaltung zeigt alle Bilder aus Design, Shop-Editor, Seiten, Blog und Newsletter mit ihrer Verwendung – ungenutzte räumst du auf.",
  date: "2026-12-21",
  kind: "Neu",
  keywords: ["Medienverwaltung", "Shop-Bilder verwalten", "Bilder aufräumen", "Mediathek Shop"],
  answer:
    "Die Medienverwaltung in wawisys zeigt alle Bilder, die du für Design, Shop-Editor, Seiten, Blog und Newsletter hochgeladen hast, und wo jedes davon verwendet wird. Mit dem Filter „Ungenutzt“ findest du Bilder, die nirgends mehr vorkommen, und löschst sie einzeln oder alle auf einmal. Produktbilder bleiben beim jeweiligen Artikel.",
  body: `
    Mit jedem Banner, jeder Landingpage und jedem Newsletter kommen Bilder dazu – und irgendwann weiß niemand mehr, welches noch gebraucht wird. Die neue Medienverwaltung schafft Überblick.

    ## Wo finde ich die Medienverwaltung?

    Links im Menü unter „Medien“, auf dem Handy unter „Einstellungen“. Seit dem 30.12. ist daraus die [Medienbibliothek](/blog/medienbibliothek) geworden – mit Hochladen, Alt-Texten und den Artikelbildern.

    ## Was zeigt sie?

    Alle Bilder aus dem Design, dem [Seiten-Baukasten](/blog/seiten-baukasten), aus Seiten und Blogbeiträgen unter „Content“ und aus dem [Newsletter](/blog/newsletter-double-opt-in) – jeweils mit der Angabe, wo sie verwendet werden.

    ## Wie räume ich auf?

    1. Mit „Ungenutzt“ nur die Bilder zeigen, die nirgends mehr vorkommen.
    2. Einzelne Bilder mit „Löschen“ entfernen – oder alle mit „Ungenutzte löschen“.

    ## Wann gilt ein Bild als verwendet?

    Wenn es im veröffentlichten Shop, im Entwurf, in einer früheren Version, in einer Seite, einem Beitrag oder einem Newsletter vorkommt. So geht beim Aufräumen nichts verloren, was du über „Frühere Versionen“ noch zurückholen könntest. Gerade hochgeladene Bilder bleiben 24 Stunden stehen, damit nichts verschwindet, bevor der Editor speichert.

    ## Und die Produktbilder?

    Die verwaltest du beim jeweiligen Artikel: bis zu 20 Bilder (JPG, PNG, WebP oder AVIF bis 10 MB), das erste ist das Titelbild. Wie Seiten und Beiträge Bilder einbinden, steht unter [Inhaltsseiten](/blog/inhaltsseiten-und-weiterleitungen).
  `,
  faq: [
    {
      q: "Kann ich versehentlich ein Bild löschen, das noch gebraucht wird?",
      a: "„Ungenutzt“ zeigt nur Bilder, die weder im Shop, im Entwurf, in früheren Versionen, Seiten, Beiträgen noch Newslettern vorkommen. Frisch hochgeladene Bilder bleiben 24 Stunden geschützt.",
    },
    {
      q: "Stehen Produktbilder in der Medienverwaltung?",
      a: "Seit dem 30.12. ja: Die Medienbibliothek zeigt sie mit Alt-Text. Hochladen und löschen kannst du sie weiter beim jeweiligen Artikel.",
    },
  ],
  related: [
    "medienbibliothek",
    "seiten-baukasten",
    "inhaltsseiten-und-weiterleitungen",
    "newsletter-double-opt-in",
  ],
} satisfies BlogPost;
