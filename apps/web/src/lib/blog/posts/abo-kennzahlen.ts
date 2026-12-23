import type { BlogPost } from "../types";

export default {
  slug: "abo-kennzahlen",
  title: "Abo-Kennzahlen verstehen: MRR, Abwanderung und Bindung",
  description:
    "Abo-Kennzahlen einfach erklärt: wie wawisys MRR, Abwanderung (Churn), Bindung nach Startmonat und Kündigungsgründe rechnet – plus Zahlungskalender und Prognose.",
  date: "2026-12-08",
  kind: "Anleitung",
  keywords: ["Abo-Kennzahlen", "MRR berechnen", "Churn Rate", "Abwanderung", "Kohortenanalyse"],
  answer:
    "Die wichtigsten Abo-Kennzahlen sind MRR (monatlich wiederkehrender Umsatz), Abwanderung (Anteil der Abos, die enden) und Bindung (wie viele Abos nach 1, 3, 6 oder 12 Monaten noch laufen). wawisys zeigt sie unter „Abos“ → „Auswertung“, dazu die Umsatzprognose für 30 und 90 Tage und die häufigsten Kündigungsgründe.",
  body: `
    Wer [Abos verkauft](/blog/abos-verkaufen), will zwei Dinge wissen: Wächst das Geschäft, und bleiben die Kunden? Die Abo-Kennzahlen in der Auswertung beantworten das auf einer Seite, ohne Tabellenkalkulation.

    ## Was ist MRR und wie rechnet wawisys ihn?

    MRR steht für „Monthly Recurring Revenue“, den monatlich wiederkehrenden Umsatz. wawisys rechnet die nächste Lieferung jedes laufenden Abos auf einen Monat um: Ein Abo über 30 € alle zwei Monate zählt mit 15 €. Pausen auf Widerruf zählen nicht mit, Beträge sind brutto.

    ## Was zählt als Abwanderung?

    Als Abgang zählen Kündigungen (im Monat der Kündigung), das Ende der Laufzeit und das Ende nach gescheiterter Zahlung. Die Abwanderung (englisch Churn) ist der Anteil dieser Abgänge an den laufenden Abos. Unter „Monate“ siehst du je Monat neue Abos, Abgänge und die Abwanderung.

    ## Was zeigt die Bindung nach Startmonat?

    Eine Kohortenansicht: Für jeden Startmonat steht, wie viele Abos nach 1, 2, 3, 6 und 12 Monaten noch laufen. So erkennst du, ob eine Aktion vor allem kurzlebige Abos gebracht hat.

    ## Welche weiteren Abo-Kennzahlen gibt es?

    - **Umsatzprognose** für die nächsten 30 und 90 Tage.
    - **Kündigungsgründe**, die häufigsten zuerst – Anlass für ein besseres Angebot beim Kündigen.
    - **Zahlungskalender** unter „Abos“: je Tag die Abbuchungen mit Status geplant, offen, bezahlt, gescheitert oder ausgefallen.
    - **Bestandsprognose:** wie viel Ware die Abo-Lieferungen der nächsten 7 oder 30 Tage brauchen. Reicht der Bestand nicht, ist die Zahl rot – Zeit für eine [Bestellung beim Lieferanten](/blog/einkauf-und-wareneingang).

    „So wird gerechnet“ unten auf der Seite erklärt jeden Begriff. Und [Claude](/blog/claude-verbinden) kennt die Zahlen auch: „Wie hoch war die Abwanderung im November?“ genügt.
  `,
  faq: [
    {
      q: "Welche Abo-Kennzahlen zeigt wawisys?",
      a: "Laufende Abos, MRR, die Umsatzprognose für 30 und 90 Tage, neue Abos und Abgänge je Monat, die Abwanderung, die Bindung nach Startmonat und die häufigsten Kündigungsgründe.",
    },
    {
      q: "Was bedeutet MRR?",
      a: "MRR ist der monatlich wiederkehrende Umsatz aus Abos. wawisys rechnet dafür die nächste Lieferung jedes laufenden Abos auf einen Monat um, brutto und ohne pausierte Abos.",
    },
    {
      q: "Wie berechnet wawisys die Abwanderung?",
      a: "Als Abgang zählen Kündigungen im Monat der Kündigung, das Ende der Laufzeit und das Ende nach gescheiterter Zahlung, bezogen auf die laufenden Abos.",
    },
    {
      q: "Wo sehe ich anstehende Abbuchungen?",
      a: "Im Zahlungskalender unter „Abos“, nach Monat oder Woche, mit Status und Tagessumme.",
    },
  ],
  related: ["abos-verkaufen", "einkauf-und-wareneingang", "claude-verbinden"],
} satisfies BlogPost;
