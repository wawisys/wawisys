import type { BlogPost } from "../types";

export default {
  slug: "rueckruf-einer-charge",
  title: "Rückruf einer Charge: Käufer anschreiben und MHD im Shop zeigen",
  seoTitle: "Rückruf einer Charge – mit wawisys",
  description:
    "Rückruf einer Charge in wawisys: vorbefüllte Mail an alle Käufer, Charge sofort gesperrt, Kopie an dich – und auf Wunsch das MHD der nächsten Charge im Shop.",
  date: "2026-12-26",
  kind: "Neu",
  keywords: ["Rückruf einer Charge", "Produktrückruf", "MHD im Shop", "Mindestens haltbar bis"],
  answer:
    "Den Rückruf einer Charge sendest du in wawisys von der Seite der Charge aus: Die Mail an alle Käufer ist vorbefüllt, du prüfst und änderst sie und sendest sie mit einem Tipp. Jede Adresse bekommt sie einmal, du bekommst eine Kopie, und die Charge ist danach gesperrt, damit der Shop sie nicht weiter verkauft. Zusätzlich kann jede Artikelseite zeigen, bis wann die nächste Charge mindestens haltbar ist.",
  body: `
    Ruft ein Lieferant eine Charge zurück oder fällt dir selbst ein Problem auf, zählt jede Stunde. Mit den [Chargen und MHD](/blog/chargen-und-mhd) weißt du schon, wer Ware aus einer Charge bekommen hat. Den Rückruf einer Charge schickst du jetzt direkt aus wawisys an diese Käufer.

    ## Wie sende ich den Rückruf einer Charge?

    1. Unter „Lager“ den Artikel öffnen und auf die betroffene Charge tippen.
    2. Unter „Rückruf an die Käufer“ steht, wie viele Adressen die Mail bekommen. Betreff und Text sind vorbefüllt – mit Shop, Artikel, Charge und MHD.
    3. Text prüfen, bei Bedarf anpassen und „Rückruf senden und Charge sperren“ tippen.

    Jede E-Mail-Adresse bekommt den Rückruf einmal, auch wenn jemand mehrmals bestellt hat. Testbestellungen bekommen keine Mail. Antworten deiner Kunden landen bei der E-Mail-Adresse deiner Firma, und du bekommst eine Kopie mit der Zahl der Empfänger.

    ## Was passiert mit der Charge nach dem Rückruf?

    Sie ist gesperrt: Sie zählt nicht mehr zum Bestand im Shop und wird nicht mehr verkauft, genau wie eine abgelaufene Charge. Neue Bestellungen kommen aus der nächsten Charge. War es ein Irrtum, hebst du die Sperre auf der Seite der Charge wieder auf. Wann du welchen Rückruf gesendet hast, steht mit Datum, Betreff und Empfängerzahl unter „Gesendete Rückrufe“.

    ## Und Bestellungen von eBay oder Amazon?

    Käufer von Marktplätzen bekommen keine Mail aus wawisys, weil du sie dort über den Marktplatz anschreibst. Die Seite der Charge listet diese Bestellungen mit Nummer und Kanal, damit keine fehlt. Mehr dazu in der [eBay-Anbindung](/blog/ebay-anbindung).

    ## Wie zeige ich das MHD im Shop?

    Im Lagerjournal des Artikels „MHD im Shop zeigen“ anhaken. Die Artikelseite zeigt dann „Mindestens haltbar bis“ mit dem Datum der Charge, die als Nächstes verkauft wird – also der mit dem frühesten MHD, die nicht abgelaufen und nicht gesperrt ist. Ist sie verkauft, springt das Datum auf die nächste Charge. Ohne Häkchen bleibt das MHD wie bisher nur in der Verwaltung.
  `,
  faq: [
    {
      q: "Kann ich den Text des Rückrufs ändern?",
      a: "Ja. Betreff und Text sind nur vorbefüllt; was du vor dem Senden änderst, geht so an die Käufer.",
    },
    {
      q: "Bekommt ein Kunde den Rückruf einer Charge doppelt, wenn er zweimal bestellt hat?",
      a: "Nein. Jede E-Mail-Adresse bekommt die Mail genau einmal, egal wie oft dort bestellt wurde.",
    },
    {
      q: "Wird das MHD im Shop bei allen Artikeln angezeigt?",
      a: "Nein. Du schaltest es je Artikel im Lagerjournal ein; ohne Häkchen bleibt es aus.",
    },
  ],
  related: ["chargen-und-mhd", "lagerplaetze-verwalten", "ebay-anbindung"],
} satisfies BlogPost;
