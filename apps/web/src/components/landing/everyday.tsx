import { Heading, Mock, MockRow, Pill, Section } from "./parts";
import { Tabs } from "./tabs";

/** „Für jeden Teil deines Alltags“ – Panels werden auf dem Server gerendert, nur die Tabs sind Client */
export function Everyday() {
  return (
    <Section tone="alt">
      <Heading
        title="Für jeden Teil deines Alltags"
        lead="Eine Oberfläche für alles, was zwischen Wareneingang und Paketaufkleber passiert."
      />
      <Tabs
        label="Bereiche"
        tabs={[
          {
            id: "bestellungen",
            label: "Bestellungen",
            ticks: [
              "Neu, bezahlt, versendet, storniert – Status auf einen Blick",
              "„Als versendet markieren“ mit Sendungsnummer, direkt am Handy",
              "Rechnung als PDF mit fortlaufender Nummer, automatisch per Mail",
            ],
            mock: (
              <Mock wide>
                <MockRow>
                  <span className="font-mono">#1004 · Merino-Mütze</span>
                  <Pill tone="paid">Bezahlt</Pill>
                </MockRow>
                <MockRow>
                  <span className="text-muted">Sendungsnummer</span>
                  <span className="font-mono">00340434…</span>
                </MockRow>
                <MockRow primary>Als versendet markieren</MockRow>
              </Mock>
            ),
          },
          {
            id: "lager",
            label: "Lager",
            ticks: [
              "Bestand pro Variante, jede Buchung im Journal nachvollziehbar",
              "Wareneingang, Korrektur, Schwund – mit Grund und Mengen-Stepper",
              "Warnung, bevor ein Artikel leerläuft",
            ],
            mock: (
              <Mock wide>
                <MockRow>
                  <span>Grund</span>
                  <span>Wareneingang</span>
                </MockRow>
                <MockRow>
                  <span>Menge</span>
                  <span className="font-mono whitespace-pre">− 12 +</span>
                </MockRow>
                <MockRow>
                  <span className="text-muted">Bestand danach</span>
                  <span className="font-mono">15</span>
                </MockRow>
              </Mock>
            ),
          },
          {
            id: "artikel",
            label: "Artikel",
            ticks: [
              "Varianten nach Größe und Farbe, eigene SKU und EAN",
              "Preis brutto, Steuersatz 19 % oder 7 %, Kleinunternehmer-Schalter",
              "Bilder werden automatisch als WebP und AVIF ausgeliefert",
            ],
            mock: (
              <Mock wide>
                <MockRow>
                  <span className="text-muted">Titel</span>
                  <span>Merino-Mütze</span>
                </MockRow>
                <div className="flex gap-1.5">
                  {["S", "M", "L", "Petrol"].map((size) => (
                    <span
                      key={size}
                      className={`inline-flex min-h-7.5 items-center rounded-full border border-border bg-surface px-3 ${size === "L" ? "text-muted line-through" : ""}`}
                    >
                      {size}
                    </span>
                  ))}
                </div>
                <MockRow>
                  <span className="text-muted">Steuersatz</span>
                  <span>19 %</span>
                </MockRow>
              </Mock>
            ),
          },
          {
            id: "team",
            label: "Team",
            ticks: [
              "Rollen nach Aufgaben: Inhaber, Verwaltung, Lager, Versand, Buchhaltung, Kundenservice",
              "Jeder sieht nur, was er braucht – auch über Claude",
              "Verlauf: wer wen wann eingeladen oder entfernt hat",
            ],
            mock: (
              <Mock wide>
                <MockRow>
                  <span>Anna</span>
                  <Pill tone="paid">Inhaber</Pill>
                </MockRow>
                <MockRow>
                  <span>Jonas</span>
                  <Pill tone="sent">Versand</Pill>
                </MockRow>
                <MockRow>
                  <span>Mira</span>
                  <Pill tone="new">Buchhaltung</Pill>
                </MockRow>
              </Mock>
            ),
          },
        ]}
      />
    </Section>
  );
}
