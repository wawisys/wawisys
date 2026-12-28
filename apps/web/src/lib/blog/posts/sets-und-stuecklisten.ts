import type { BlogPost } from "../types";

export default {
  slug: "sets-und-stuecklisten",
  title: "Sets und Stücklisten: Geschenksets aus vorhandenen Artikeln",
  description:
    "Sets und Stücklisten in wawisys: Ein Set hat eigenen Preis, aber keinen eigenen Bestand – es ist so oft lieferbar, wie alle Inhalte reichen. Ideal für Bundles.",
  date: "2026-12-21",
  updated: "2026-12-28",
  kind: "Neu",
  keywords: [
    "Stücklisten",
    "Sets und Bundles",
    "Geschenkset",
    "Bundle Bestand",
    "Stückliste Warenwirtschaft",
  ],
  answer:
    "Mit Sets und Stücklisten stellst du in wawisys Artikel aus anderen Artikeln zusammen, etwa ein Geschenkset aus drei Produkten. Ein Set hat einen eigenen Preis, aber keinen eigenen Bestand: Es ist so oft lieferbar, wie alle Inhalte reichen. Beim Verkauf gehen die Inhalte vom Lager, beim Storno zurück.",
  body: `
    Geschenksets, Probierpakete, Starter-Kits: Bundles verkaufen sich gut, machen im Lager aber oft Ärger. Wird das Set separat gezählt, stimmt der Bestand der Einzelteile nicht mehr. In wawisys rechnet das Set mit seinen Inhalten.

    ## Wie lege ich ein Set an?

    1. Einen Artikel anlegen, z. B. „Geschenkset Tee“ – auch mit Varianten, siehe [Set mit Varianten](/blog/set-mit-varianten).
    2. Unter „Set (Stückliste)“ „Dieser Artikel ist ein Set“ anhaken.
    3. Die Inhalte mit Menge wählen, z. B. 2× Grüntee, 1× Teesieb.
    4. „Set speichern“ tippen und den Preis des Sets festlegen.

    ## Wie wird der Bestand berechnet?

    Ein Set hat keinen eigenen Bestand. Es ist so oft lieferbar, wie alle Inhalte reichen: Sind 10 Grüntees und 3 Teesiebe da, ist das Set dreimal lieferbar. Beim Verkauf gehen die Inhalte vom [Lager](/blog/lager-und-mindestbestand), beim Storno zurück.

    ## Was steht auf Lieferschein und Packliste?

    Der [Lieferschein](/blog/lieferschein-und-packliste) zeigt das Set mit seinem Inhalt, und die Packliste zählt die einzelnen Teile, die aus dem Lager kommen.

    ## Wie kaufe ich für Sets ein?

    Gar nicht direkt: Sets werden nicht eingekauft, nur ihre Inhalte. Der [Bestellvorschlag](/blog/einkauf-und-wareneingang) schlägt die Einzelteile vor.

    ## Kommen Stücklisten beim Umzug mit?

    Ja. Stücklisten bzw. Bundles aus weclapp, plentyONE und Billbee werden Sets; der Inhalt wird am Ende des Imports zugeordnet. Fehlt ein Inhalt, etwa eine Dienstleistung, bleibt das Set leer und nicht bestellbar – der Bericht nennt es.

    ## Gut zu wissen

    Ein Artikel, der in einem Set steckt, lässt sich erst löschen, wenn er dort herausgenommen ist. Packst du Sets vorher, etwa Geschenkkörbe, kannst du [Sets vorproduzieren](/blog/sets-vorproduzieren): Dann hat das Set eigenen Bestand und wird im Lager gefertigt.
  `,
  faq: [
    {
      q: "Hat ein Set einen eigenen Lagerbestand?",
      a: "Nein. Ein Set ist so oft lieferbar, wie alle seine Inhalte reichen; beim Verkauf werden die Inhalte abgebucht.",
    },
    {
      q: "Werden Stücklisten aus weclapp übernommen?",
      a: "Ja. Stücklisten und Bundles aus weclapp, plentyONE und Billbee werden beim Umzug Sets in wawisys.",
    },
    {
      q: "Kann ein Set Varianten haben?",
      a: "Ja, seit dem 27. Dezember 2026: Jede Variante des Sets, etwa jede Größe, bekommt ihren eigenen Inhalt mit Mengen.",
    },
  ],
  related: ["lager-und-mindestbestand", "lieferschein-und-packliste", "einkauf-und-wareneingang"],
} satisfies BlogPost;
