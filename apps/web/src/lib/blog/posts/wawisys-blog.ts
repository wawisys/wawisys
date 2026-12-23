import type { BlogPost } from "../types";

export default {
  slug: "wawisys-blog",
  title: "Der wawisys-Blog: Neuigkeiten und Anleitungen für Händler",
  description:
    "Im wawisys-Blog steht zu jeder neuen Funktion ein Beitrag, dazu Anleitungen zu Shop, Lager, Versand, Zahlung und Buchhaltung – aus Händlersicht.",
  date: "2026-12-23",
  kind: "Neuigkeiten",
  keywords: [
    "wawisys-Blog",
    "Warenwirtschaft Anleitung",
    "Online-Shop Tipps",
    "Neuigkeiten wawisys",
  ],
  answer:
    "Im wawisys-Blog erscheint zu jeder neuen Funktion ein Beitrag am Tag ihrer Veröffentlichung. Dazu kommen Anleitungen zu Shop, Lager, Versand, Zahlung, Abos und Buchhaltung, jeweils mit den Schritten im Admin und Antworten auf häufige Fragen. Neue Beiträge kannst du per RSS abonnieren.",
  body: `
    wawisys wächst schnell: Allein im Dezember kamen E-Rechnung, DATEV-Export, Einkauf, Sets, Lieferschein und Mahnwesen dazu. Damit du den Überblick behältst, gibt es ab heute den wawisys-Blog.

    ## Was steht im wawisys-Blog?

    - **Neu:** zu jeder veröffentlichten Funktion ein Beitrag – was sie kann, wie du sie einschaltest und was du wissen solltest. Der jüngste: [Kauf auf Rechnung mit Mahnwesen](/blog/kauf-auf-rechnung-mahnwesen).
    - **Anleitungen:** Schritt für Schritt durch die wichtigsten Bereiche, vom [Shop-Umzug](/blog/shop-umzug) bis zur [Eröffnung](/blog/shop-eroeffnen).
    - **Neuigkeiten** rund um wawisys.

    ## Wie bleibe ich auf dem Laufenden?

    Über den [RSS-Feed](/blog/feed.xml) – jeder Feed-Reader zeigt dir neue Beiträge an. Im Admin findest du außerdem die Hilfe, in der jeder Schritt zur richtigen Seite führt.

    ## Wo fange ich an?

    Neu bei wawisys? Dann lies zuerst [wawisys ist da](/blog/warenwirtschaft-und-online-shop) und die [Prüfliste zur Eröffnung](/blog/shop-eroeffnen).
  `,
  faq: [
    {
      q: "Wie oft erscheinen neue Beiträge?",
      a: "Zu jeder neuen Funktion erscheint am Tag ihrer Veröffentlichung ein Beitrag, dazu Anleitungen zu bestehenden Bereichen.",
    },
    {
      q: "Kann ich den wawisys-Blog abonnieren?",
      a: "Ja, neue Beiträge kommen über den RSS-Feed unter wawisys.com/blog/feed.xml.",
    },
  ],
  related: [
    "warenwirtschaft-und-online-shop",
    "open-source-warenwirtschaft",
    "kauf-auf-rechnung-mahnwesen",
    "shop-eroeffnen",
  ],
} satisfies BlogPost;
