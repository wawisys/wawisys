import type { BlogPost } from "../types";

export default {
  slug: "staffelpreise-im-online-shop",
  title: "Staffelpreise im Online-Shop – Mengenrabatt ab der zehnten Packung",
  seoTitle: "Staffelpreise im Online-Shop mit wawisys",
  description:
    "Staffelpreise im Online-Shop mit wawisys: ab 10 Stück 5 %, für alle Kunden oder nur für eine Kundengruppe. Produktseite und Warenkorb zeigen die Stufen.",
  date: "2026-12-26",
  kind: "Neu",
  keywords: ["Staffelpreise", "Mengenrabatt", "Staffelrabatt", "Mengenpreise Online-Shop"],
  answer:
    "Staffelpreise legst du in wawisys direkt am Artikel an: zum Beispiel ab 10 Stück 5 % und ab 50 Stück 10 % Rabatt. Die Stufen gelten für alle Kunden oder nur für eine Kundengruppe wie „Händler“. Alle Varianten eines Artikels zählen zusammen. Der Shop zeigt die Stufen auf der Produktseite und sagt im Warenkorb, wie viel bis zur nächsten fehlt.",
  body: `
    Wer mehr kauft, will weniger pro Stück zahlen. Im Laden handelt man das an der Theke aus, im Online-Shop braucht es dafür Staffelpreise. Ohne sie bleibt nur ein Rabattcode, den jeder weitergeben kann, oder eine Mail mit der Bitte um ein Angebot. Beides kostet Zeit und oft den Auftrag.

    ## Wie lege ich Staffelpreise an?

    Auf der Artikelseite im Admin gibt es den Abschnitt „Staffelpreise“. Dort wählst du, für wen die Stufe gilt, ab wie vielen Stück und wie viel Prozent Rabatt. Eine Stufe sieht zum Beispiel so aus: alle Kunden, ab 10 Stück, 5 %. Bis zu zehn Stufen je Artikel sind möglich. Daneben steht als Beispiel, was ein Stück dann kostet.

    Der Rabatt in Prozent gilt für alle Varianten des Artikels, auch wenn die Varianten verschieden viel kosten. Du pflegst also eine Staffel statt einer für jede Größe. Soll eine Größe einen runden Preis bekommen, nimmst du [feste Staffelpreise](/blog/feste-staffelpreise).

    ## Welche Menge zählt für die Staffel?

    Alle Varianten eines Artikels zählen zusammen. Kauft jemand 5 × Kaffee in 250 g und 5 × in 1 kg, sind das 10 Stück, und die Stufe „ab 10“ gilt für beide. Abo-Positionen zählen nicht mit, denn ein [Abo](/blog/abos-verkaufen) hat seinen eigenen Preis.

    ## Wie sehen Kunden die Staffelpreise?

    Auf der Produktseite steht unter dem Preis eine kleine Tabelle mit allen Stufen und dem Stückpreis. Im Warenkorb steht bei der Position, ob ein Staffelpreis gilt. Fehlen noch ein paar Stück bis zur nächsten Stufe, sagt der Warenkorb das: „Noch 2 Stück, dann 10 % günstiger“. In der Kasse, in der Bestellung und auf der Rechnung steht der Preis, den der Kunde wirklich zahlt.

    ## Staffelpreise für Händler und Gastro

    Für Geschäftskunden legst du eigene Stufen an, nur für ihre Kundengruppe. Hat eine Gruppe eigene Stufen, gelten für sie nur diese; alle anderen sehen die Stufen für alle. So bekommt der Großhandel ab 20 Stück 15 %, Endkunden ab 10 Stück 5 %. Die Gruppe richtest du wie bei den [B2B-Preisen](/blog/b2b-preise-im-online-shop) ein, die Preise gelten angemeldet im [Kundenkonto](/blog/kundenkonto-im-online-shop).

    Rabatte addieren sich nicht. Treffen Gruppenrabatt, fester Gruppenpreis, Mitgliederrabatt und Staffel zusammen, zahlt der Kunde den niedrigsten Preis. So bleibt deine Marge planbar. Wie viel am Ende übrig bleibt, zeigt die [Marge am Artikel](/blog/marge-berechnen).
  `,
  faq: [
    {
      q: "Gelten Staffelpreise auch für Gäste ohne Kundenkonto?",
      a: "Ja, die Stufen für alle Kunden gelten auch ohne Anmeldung. Nur Stufen für eine Kundengruppe brauchen ein Kundenkonto, damit der Shop die Gruppe kennt.",
    },
    {
      q: "Werden Staffelpreise und Rabattcodes zusammen gerechnet?",
      a: "Ein Rabattcode kommt zum Schluss auf den Warenwert, also auch auf Staffelpreise. Gruppenrabatt, Mitgliederrabatt und Staffel dagegen addieren sich nicht, es gilt der beste Preis.",
    },
    {
      q: "Kann ich feste Staffelpreise in Euro statt Prozent eingeben?",
      a: "Ja, seit Januar 2027. Neben Prozent, die für alle Varianten gelten, gibt es feste Staffelpreise in Euro je Variante, auch per Import.",
    },
  ],
  related: [
    "feste-staffelpreise",
    "b2b-preise-im-online-shop",
    "kundenkonto-im-online-shop",
    "rabattcodes",
  ],
} satisfies BlogPost;
