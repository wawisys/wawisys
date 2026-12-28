import type { BlogPost } from "../types";

export default {
  slug: "sets-vorproduzieren",
  title: "Sets vorproduzieren: Geschenkkörbe fertigen, mit Bestand und MHD",
  seoTitle: "Sets vorproduzieren – Fertigung mit Bestand | wawisys",
  description:
    "Sets vorproduzieren in wawisys: Geschenkkörbe aus dem Rezept fertigen, Inhalte nach MHD abbuchen, Fertigware mit eigener Charge verkaufen und wieder zerlegen.",
  date: "2026-12-28",
  kind: "Neu",
  keywords: ["Sets vorproduzieren", "Fertigung", "Geschenkkorb", "Stückliste fertigen"],
  answer:
    "Sets vorproduzieren heißt in wawisys: Ein Set mit dem Schalter „Vorproduziert“ bekommt eigenen Bestand, sein Inhalt ist das Rezept. Im Lagerjournal tippst du auf „Fertigen“, wawisys bucht die Inhalte ab, die früheste MHD zuerst, und die Fertigware ein. Verkauft wird nur, was gefertigt ist. Was zu viel ist, zerlegst du wieder, dann gehen die Inhalte in ihre Chargen zurück.",
  body: `
    Ein normales Set in wawisys hat keinen eigenen Bestand: Es ist so oft lieferbar, wie seine Inhalte reichen, und beim Verkauf gehen die Inhalte vom Lager. Das passt für Bundles, die du erst beim Packen zusammenstellst, wie im Beitrag [Sets und Stücklisten](/blog/sets-und-stuecklisten). Wer Geschenkkörbe, Probierpakete oder Adventskalender aber vorher packt, hat fertige Ware im Regal. Dafür kannst du jetzt Sets vorproduzieren: mit eigenem Bestand, gefertigt im Lager.

    ## Wann lohnt es sich, Sets vorzuproduzieren?

    Immer dann, wenn das Zusammenstellen Arbeit ist und vor dem Verkauf passiert: Körbe werden verpackt und verschnürt, Kalender befüllt, Pakete mit Karte versehen. Dann zählt im Shop, was fertig gepackt dasteht, und nicht, wie viele Körbe die Einzelteile theoretisch hergäben. Die Einzelteile bleiben frei für den Einzelverkauf, bis du fertigst.

    ## Wie stelle ich ein Set auf vorproduziert um?

    1. Am Artikel unter „Set (Stückliste)“ „Dieser Artikel ist ein Set“ anhaken.
    2. „Vorproduziert (eigener Bestand)“ wählen.
    3. Den Inhalt mit Mengen eintragen. Das ist dein Rezept, bei Varianten eines je Variante.
    4. „Set speichern“ tippen.

    Danach hat der Artikel eigenen Bestand wie jede andere Ware: Er erscheint in der Lagerliste, in der Warnliste beim Mindestbestand und im Shop mit genau der Menge, die gefertigt ist. Im Shop steht der Inhalt weiter unter „Im Set enthalten“.

    ## Wie fertige ich im Lager?

    Im [Lagerjournal](/blog/lager-und-mindestbestand) des Artikels steht die Karte „Fertigung“. Sie zeigt das Rezept, wie viel von jedem Inhalt verkäuflich da ist und für wie viele Stück das reicht. Du gibst die Menge ein, bei mehreren Lagern auch das Lager, und tippst auf „Fertigen“.

    wawisys bucht dann in einem Schritt die Inhalte ab und die Fertigware ein. Reicht ein Inhalt nicht, wird gar nichts gebucht, und die Meldung nennt, was fehlt. Im Lagerjournal stehen alle Buchungen mit dem Grund „Fertigung“.

    ## Wie funktionieren Sets vorproduzieren und MHD zusammen?

    Bei Ware mit [Chargen und MHD](/blog/chargen-und-mhd) nimmt die Fertigung wie der Verkauf die Charge mit dem frühesten MHD zuerst. Abgelaufene, gesperrte und im MHD-Angebot stehende Chargen bleiben liegen. Hat der Geschenkkorb selbst Chargenpflicht, bekommt jede Fertigung eine eigene Charge. Die Nummer schlägt wawisys vor, etwa F261228 für den 28.12.2026, und das MHD ist mit dem frühesten MHD der Inhalte vorbefüllt. Legst du ein späteres MHD fest, weist wawisys darauf hin.

    ## Kann ich Gefertigtes wieder zerlegen?

    Ja. Unter „Letzte Fertigungen“ steht bei jeder Fertigung „Zerlegen“. Die Fertigware geht aus ihrer Charge ab, die Inhalte gehen in genau die Chargen zurück, aus denen sie kamen. Zerlegen lässt sich höchstens, was von dieser Fertigung noch nicht zerlegt ist.

    ## Was gilt im Einkauf?

    Vorproduziertes wird gefertigt, nicht eingekauft. Es steht deshalb nicht im Bestellvorschlag und bekommt keinen Lieferanten. Dafür zählt der Verbrauch der Inhalte in der Fertigung im [Bestellvorschlag](/blog/bestellvorschlag-aus-abverkauf) wie ein Verkauf, abzüglich des Zerlegten. Im [Lagerwert zum Stichtag](/blog/lagerwert-zum-stichtag) zählt die Fertigware mit der Summe der Einkaufspreise ihrer Inhalte.
  `,
  faq: [
    {
      q: "Was ist der Unterschied zwischen Set und vorproduziertem Set?",
      a: "Ein Set hat keinen eigenen Bestand und ist so oft lieferbar, wie seine Inhalte reichen. Um Sets vorproduzieren zu können, schaltest du „Vorproduziert“ ein: Dann hat das Set eigenen Bestand, und verkauft wird nur, was im Lager gefertigt ist.",
    },
    {
      q: "Welche Charge nimmt die Fertigung?",
      a: "Die mit dem frühesten MHD, wie beim Verkauf. Abgelaufene, gesperrte und im MHD-Angebot stehende Chargen nimmt sie nicht.",
    },
    {
      q: "Kann ich ein vorproduziertes Set wieder zum normalen Set machen?",
      a: "Ja, sobald es keinen eigenen Bestand mehr hat. Vorher zerlegst du die Fertigware oder buchst sie unter Lager aus.",
    },
  ],
  related: ["sets-und-stuecklisten", "chargen-und-mhd", "bestellvorschlag-aus-abverkauf"],
} satisfies BlogPost;
