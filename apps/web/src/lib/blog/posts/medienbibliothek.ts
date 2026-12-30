import type { BlogPost } from "../types";

export default {
  slug: "medienbibliothek",
  title: "Medienbibliothek: Shop-Bilder hochladen, Alt-Texte pflegen, alles finden",
  seoTitle: "Medienbibliothek für den Online-Shop – wawisys",
  description:
    "Neu: die Medienbibliothek in wawisys – Bilder hochladen, Alt-Texte pflegen, nach Art filtern und suchen, Artikelbilder inklusive. Mit eigenem Menüpunkt.",
  date: "2026-12-30",
  kind: "Neu",
  keywords: [
    "medienbibliothek",
    "Bilder hochladen Online-Shop",
    "Alt-Text Bilder",
    "Mediathek Shop",
  ],
  answer:
    "Die Medienbibliothek in wawisys hat einen eigenen Menüpunkt „Medien“. Dort lädst du Bilder per Ziehen oder Auswählen hoch, auch mehrere auf einmal, trägst je Bild einen Alt-Text ein und findest alles über Suche und Filter – Design, Seiten und Blog sowie Artikelbilder. Hochgeladene Bilder stehen danach im Shop-Editor bereit.",
  body: `
    Bisher kamen Bilder nur über den Shop-Editor oder den Artikel in den Shop. Die neue Medienbibliothek bündelt alles an einem Ort – und du kannst Bilder vorab hochladen, bevor du eine Seite baust.

    ## Was kann die Medienbibliothek?

    - **Hochladen:** Bilder in das Feld ziehen oder antippen und mehrere auswählen, je Bild bis 3 MB. wawisys rechnet sie in passende Größen um.
    - **Alt-Text:** Unter jedem Bild beschreibst du, was es zeigt. Der Text erscheint im Shop am Banner, am Aktionsbanner und an „Bild mit Text“ – gut für Screenreader und Suchmaschinen.
    - **Suche und Filter:** nach Name, Alt-Text oder Artikel suchen und nach „Design und Editor“, „Seiten und Blog“ oder „Artikel“ eingrenzen.
    - **Verwendung und Aufräumen:** Jedes Bild zeigt, wo es vorkommt; „Ungenutzt“ findet Bilder, die nirgends mehr gebraucht werden.

    ## Wo finde ich die Medienbibliothek?

    Links im Menü unter „Medien“, auf dem Handy unter „Einstellungen“. Die frühere [Medienverwaltung](/blog/medienverwaltung) ist darin aufgegangen.

    ## Wie nutze ich die Bilder danach?

    Im [Seiten-Baukasten](/blog/seiten-baukasten) wählst du sie bei jedem Bildfeld unter den vorhandenen Bildern. Wenn du [Claude verbunden](/blog/claude-verbinden) hast, kann Claude sie auch für Entwürfe nutzen, etwa als Banner einer Landingpage; veröffentlichen kannst nur du.

    ## Und die Artikelbilder?

    Sie stehen mit in der Medienbibliothek, damit du ihre Alt-Texte an einem Ort pflegen kannst. Hochladen, sortieren und löschen kannst du sie weiterhin beim jeweiligen Artikel.
  `,
  faq: [
    {
      q: "Wie viele Bilder kann ich in die Medienbibliothek laden?",
      a: "Mehrere auf einmal, jedes bis 3 MB. Die Seite zeigt bis zu 120 Bilder gleichzeitig – den Rest findest du über die Suche.",
    },
    {
      q: "Wofür brauche ich in der Medienbibliothek einen Alt-Text?",
      a: "Er beschreibt das Bild für Menschen, die es nicht sehen, und für Suchmaschinen. Ohne Alt-Text gilt ein Bild im Shop als reiner Schmuck.",
    },
  ],
  related: ["medienverwaltung", "seiten-baukasten", "claude-verbinden"],
} satisfies BlogPost;
