import { VIDEO_SHOP_OPENING } from "@wawisys/ui/videos";
import type { BlogPost } from "../types";

export default {
  slug: "shop-eroeffnen",
  title: "Online-Shop eröffnen: die Prüfliste vor dem Livegang",
  description:
    "Online-Shop eröffnen in fünf Pflichtpunkten: Firmenprofil, Rechtstexte, Versandzone und Zahlart. So führt die Prüfliste in wawisys dich sicher zum Livegang.",
  date: "2026-12-07",
  updated: "2026-12-28",
  kind: "Anleitung",
  keywords: [
    "Shop eröffnen",
    "Online-Shop eröffnen",
    "Shop Livegang",
    "Impressum",
    "Widerrufsbelehrung",
    "Rechtstexte Shop",
  ],
  answer:
    "Um in wawisys einen Online-Shop eröffnen zu können, brauchst du fünf Pflichtpunkte: einen Tarif, ein Firmenprofil mit Anschrift und Steuernummer, AGB, Widerrufsbelehrung und Datenschutzerklärung, mindestens eine Versandzone und eine Zahlart für echtes Geld. Die Prüfliste unter Einstellungen → „Shop eröffnen“ führt zu jedem Punkt; danach genügt ein Tipp auf „Shop eröffnen“.",
  body: `
    Jeder neue Shop startet in wawisys als Entwurf. Besucher sehen einen Vorschau-Hinweis, Bestellungen sind Testbestellungen, und Suchmaschinen bleiben draußen. So kannst du in Ruhe einrichten, Testbestellungen aufgeben und Mails prüfen.

    ## Was brauche ich, um meinen Shop eröffnen zu können?

    Unter Einstellungen → „Shop eröffnen“ steht die Liste „Vor dem Eröffnen“. Jeder Punkt führt zur passenden Seite:

    1. **Abo-Tarif** für wawisys.
    2. **Firmenprofil** mit Anschrift, E-Mail für Kunden und Steuernummer oder USt-IdNr. – daraus entstehen Impressum und Rechnungen.
    3. **AGB, Widerrufsbelehrung und Datenschutzerklärung** unter Rechtstexte, je mindestens 200 Zeichen. Für die Widerrufsbelehrung gibt es „Gesetzliches Muster einsetzen“.
    4. **Mindestens eine Versandzone** mit Ländern, Versandkosten und Lieferzeit – optional mit [Versandetiketten](/blog/versandetiketten-sendcloud-dhl).
    5. **Eine Zahlart für echtes Geld** – Mollie, PayPal, Stripe oder Vorkasse, siehe [Zahlarten im Shop](/blog/zahlarten-im-shop).

    Sind alle erledigt, tippst du „Shop eröffnen“ und bestätigst. Ab dann sind Bestellungen echt und verbindlich, und Suchmaschinen dürfen den Shop aufnehmen. Soll er noch nicht bei Google stehen, kannst du vorher den [Shop auf noindex](/blog/shop-auf-noindex-setzen) setzen.

    ## Woher kommt das Impressum?

    Aus dem Firmenprofil. Ergänzungen wie Registergericht oder Handelsregisternummer trägst du unter Rechtstexte darunter ein. Die Seite „Versand & Zahlung“ entsteht automatisch aus deinen Einstellungen. Das [Gewährleistungslabel](/blog/gewaehrleistungslabel-online-shop) der EU zeigt der Shop von selbst.

    ## Was ist vor der Eröffnung noch sinnvoll?

    - Aktive Artikel mit Bestand – sie sind nur empfohlen, aber ohne Bestand kann niemand bestellen.
    - Ein Design und eine Startseite aus dem [Seiten-Baukasten](/blog/seiten-baukasten).
    - Die eigene [Domain](/blog/eigene-domain) – der Shop ist aber immer auch unter deiner wawisys-Adresse erreichbar.

    Das Dashboard zeigt unter „Nächster Schritt“, welcher Pflichtpunkt noch fehlt. Zurück in die Vorschau geht es jederzeit mit „Shop schließen (Vorschau)“. Eröffnen und schließen darf nur der Inhaber.

    wawisys liefert keine Rechtsberatung: Lass deine Texte prüfen oder nutze einen Rechtstexte-Dienst.
  `,
  faq: [
    {
      q: "Sind Bestellungen vor der Eröffnung echt?",
      a: "Nein. Solange der Shop im Entwurf ist, sind alle Bestellungen Testbestellungen und Besucher sehen einen Vorschau-Hinweis.",
    },
    {
      q: "Erstellt wawisys meine AGB und Datenschutzerklärung?",
      a: "Nein. Das Impressum entsteht aus dem Firmenprofil und für die Widerrufsbelehrung gibt es das gesetzliche Muster. AGB und Datenschutzerklärung fügst du selbst ein, am besten von einem Rechtstexte-Dienst.",
    },
    {
      q: "Kann ich den Shop wieder schließen?",
      a: "Ja. „Shop schließen (Vorschau)“ setzt ihn zurück in den Entwurf. Den Shop eröffnen und schließen darf nur der Inhaber.",
    },
  ],
  related: ["zahlarten-im-shop", "versandetiketten-sendcloud-dhl", "eigene-domain"],
  video: VIDEO_SHOP_OPENING,
} satisfies BlogPost;
