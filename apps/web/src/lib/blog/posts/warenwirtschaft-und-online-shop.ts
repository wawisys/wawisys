import type { BlogPost } from "../types";

export default {
  slug: "warenwirtschaft-und-online-shop",
  title: "wawisys ist da: Warenwirtschaft und Online-Shop in einer App",
  seoTitle: "wawisys: Warenwirtschaft und Online-Shop in einer App",
  description:
    "wawisys verbindet Warenwirtschaft und Online-Shop für kleine Händler: Artikel, Lager, Bestellungen und Abos in einer App, am Handy, gehostet in Deutschland.",
  date: "2026-12-05",
  kind: "Neuigkeiten",
  keywords: [
    "Warenwirtschaft und Online-Shop",
    "Warenwirtschaft für kleine Händler",
    "Shopsystem",
    "Open Source",
  ],
  answer:
    "wawisys ist eine schlanke Warenwirtschaft und Online-Shop in einer App für kleine Händler. Artikel, Bestand, Bestellungen, Rechnungen, Kunden und Abos liegen an einem Ort und lassen sich am Schreibtisch wie am Handy bedienen. wawisys Cloud läuft bei mittwald in Deutschland, der Quellcode ist Open Source unter der AGPL-3.0, und in keinem Tarif gibt es eine Umsatzbeteiligung.",
  body: `
    Kleine Händler arbeiten oft mit drei, vier Werkzeugen gleichzeitig: ein Shopsystem, eine Tabelle für den Bestand, ein Programm für Rechnungen und irgendwo noch die Abos. Jede Lücke dazwischen kostet Zeit – und sorgt für Fehler, wenn der Bestand im Shop nicht zum Regal passt. wawisys bringt Warenwirtschaft und Online-Shop in eine App.

    ## Was kann wawisys als Warenwirtschaft und Online-Shop?

    - **Artikel** mit Varianten, SKU, EAN, Preisen, Bildern und Steuersatz – auch digitale Artikel zum Herunterladen und [Sets aus mehreren Artikeln](/blog/sets-und-stuecklisten).
    - **Lager** mit Bestand je Variante, Mindestbestand, mehreren Lagerorten und einem Journal, das jede Buchung zeigt – mehr dazu im Beitrag über [Lager und Mindestbestand](/blog/lager-und-mindestbestand).
    - **Bestellungen** von der Zahlung über Versand und Etikett bis zur Rechnung als E-Rechnung.
    - **Kunden**, die aus dem Shop automatisch entstehen – mit Export und Löschung nach DSGVO.
    - **Ein eigener Shop** unter deinname.wawisys.com, auf Wunsch mit [eigener Domain](/blog/eigene-domain).
    - **[Abos und Mitgliedschaften](/blog/abos-verkaufen)** ohne Zusatz-App.

    ## Für wen ist wawisys gemacht?

    Für Händler, die ein überschaubares Sortiment selbst verwalten: Manufakturen, Onlinehändler mit eigenem Lager, Abo-Anbieter, Läden mit Webshop. Wer heute Shopify, WooCommerce oder Shopware nutzt oder eine Warenwirtschaft wie plentyONE, weclapp oder Billbee, kann [mit allen Daten umziehen](/blog/shop-umzug).

    ## Warum mobile first?

    Weil Handel nicht nur am Schreibtisch passiert. wawisys ist fürs Handy gebaut: große Schaltflächen, eine Navigation unten am Bildschirm, alles mit dem Daumen erreichbar. Eine Bestellung als versendet markieren geht am Packtisch genauso wie im Büro.

    ## Wo liegen die Daten?

    wawisys Cloud läuft bei mittwald in Deutschland. Der Quellcode steht unter der AGPL-3.0 offen auf [GitHub](https://github.com/wawisys/wawisys) – wer möchte, kann wawisys auch selbst betreiben.

    ## Wie fange ich an?

    Der [Demo-Shop](https://demo.wawisys.com) zeigt, wie ein Shop aussieht. Ein eigenes Konto legst du unter [Jetzt starten](https://app.wawisys.com/registrieren) an; jeder Shop beginnt als Entwurf, bis du ihn [eröffnest](/blog/shop-eroeffnen). Die Tarife stehen auf der [Startseite](/#preise).
  `,
  faq: [
    {
      q: "Was ist wawisys?",
      a: "wawisys ist Warenwirtschaft und Online-Shop in einem, gemacht für kleine Händler. Artikel, Lager, Bestellungen, Rechnungen, Kunden und Abos werden in einer App verwaltet.",
    },
    {
      q: "Ist wawisys Open Source?",
      a: "Ja. Der Quellcode steht unter der AGPL-3.0 auf GitHub. wawisys Cloud ist die gehostete Fassung bei mittwald in Deutschland.",
    },
    {
      q: "Nimmt wawisys eine Umsatzbeteiligung?",
      a: "Nein. In keinem Tarif gibt es eine Umsatzbeteiligung; das Geld deiner Kunden geht über deinen Zahlungsanbieter direkt an dich.",
    },
  ],
  related: ["shop-umzug", "shop-eroeffnen", "zahlarten-im-shop"],
} satisfies BlogPost;
