import type { BlogPost } from "../types";

export default {
  slug: "zahlungserinnerungen-vorkasse",
  title: "Zahlungserinnerung bei Vorkasse: automatisch erinnern und stornieren",
  seoTitle: "Zahlungserinnerung bei Vorkasse – automatisch",
  description:
    "Zahlungserinnerung bei Vorkasse automatisch: nach 7 Tagen erinnern, nach 14 Tagen letzte Erinnerung, nach 21 Tagen stornieren – mit Bestand zurück ins Lager.",
  date: "2026-12-22",
  kind: "Neu",
  keywords: [
    "Zahlungserinnerung",
    "Vorkasse",
    "Zahlungserinnerung Vorlage",
    "unbezahlte Bestellung stornieren",
    "Überweisung Shop",
  ],
  answer:
    "Bei Vorkasse schickt wawisys auf Wunsch automatisch eine Zahlungserinnerung, wenn das Geld ausbleibt: standardmäßig nach 7 Tagen eine Erinnerung, nach 14 Tagen die letzte und nach 21 Tagen das Storno mit Rückbuchung des Bestands. Du schaltest das unter Einstellungen → „Zahlung“ ein und passt die Fristen an. Einzeln geht es mit „Zahlungserinnerung senden“ in der Bestellung.",
  body: `
    Vorkasse per Überweisung ist günstig, aber nicht jeder Kunde überweist sofort. Bisher hieß das: Kontoauszüge abgleichen, Mails schreiben, irgendwann stornieren. Das läuft jetzt von selbst.

    ## Wie schalte ich Zahlungserinnerungen ein?

    1. Unter Einstellungen → „Zahlung“ bei „Vorkasse per Überweisung“ die Erinnerungen einschalten.
    2. Die Fristen festlegen. Standard: Erinnerung nach 7, letzte Erinnerung nach 14, Storno nach 21 Tagen.
    3. Speichern.

    Leere Felder schalten die letzte Erinnerung bzw. das Storno ab. Ab Werk ist alles aus – du entscheidest.

    ## Was passiert beim Storno?

    Die Bestellung wird storniert, der Bestand geht zurück ins [Lager](/blog/lager-und-mindestbestand), und du bekommst eine Mail. So bleibt reservierte Ware nicht ewig blockiert.

    ## Kann ich auch von Hand erinnern?

    Ja. In der Bestellung „Zahlungserinnerung senden“ tippen. Ist das Geld da, tippst du „Zahlung eingegangen“ – dann rückt die Bestellung zu „Zu versenden“.

    ## Was ist mit Kauf auf Rechnung?

    Dort ist es umgekehrt: Die Ware geht zuerst raus, gezahlt wird danach. Dafür gibt es Mahnstufen mit Mahngebühr und Mahn-PDF – siehe [Kauf auf Rechnung mit Mahnwesen](/blog/kauf-auf-rechnung-mahnwesen). Alle Zahlarten im Überblick stehen unter [Zahlarten im Online-Shop](/blog/zahlarten-im-shop).
  `,
  faq: [
    {
      q: "Wann schickt wawisys eine Zahlungserinnerung bei Vorkasse?",
      a: "Wenn du es einschaltest, standardmäßig 7 Tage nach der Bestellung, die letzte Erinnerung nach 14 Tagen. Die Fristen stellst du selbst ein.",
    },
    {
      q: "Werden unbezahlte Vorkasse-Bestellungen automatisch storniert?",
      a: "Auf Wunsch ja, standardmäßig nach 21 Tagen. Der Bestand wird zurückgebucht, und du bekommst eine Mail. Ein leeres Feld schaltet das Storno ab.",
    },
    {
      q: "Sind Zahlungserinnerungen ab Werk eingeschaltet?",
      a: "Nein. Die Erinnerungen sind aus, bis du sie unter Einstellungen → „Zahlung“ einschaltest.",
    },
  ],
  related: ["kauf-auf-rechnung-mahnwesen", "zahlarten-im-shop", "lager-und-mindestbestand"],
} satisfies BlogPost;
