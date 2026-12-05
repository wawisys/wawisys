import { Bar, Heading, Section } from "./parts";

const STEPS = [
  "Verbinden",
  "Vorschau und Probelauf",
  "Import im Hintergrund",
  "Erneuter Abgleich bis zum Umzugstag",
  "Domain umstellen",
];

// Muster wie im Importer: alte Shopify-Adressen → Pfade der wawisys-Shops
const REDIRECTS = [
  ["/products/merino-muetze", "/produkt/merino-muetze"],
  ["/collections/schals", "/kategorie/schals"],
  ["/products/leinenschal-sand", "/produkt/leinenschal-sand"],
];

export function Migration() {
  return (
    <Section id="umzug" tone="ink">
      <div className="grid items-center gap-10 lg:grid-cols-[1fr_1.1fr]">
        <div className="min-w-0">
          <Heading
            ink
            title="Umziehen, ohne von vorn anzufangen"
            lead="Verbinde deinen alten Shop mit einem Lese-Schlüssel. wawisys übernimmt Artikel, Varianten, Bilder, Bestand und Kunden – und leitet alte Adressen weiter, damit dein Google-Ranking bleibt."
          />
          <ol className="-mt-4 grid gap-2.5">
            {STEPS.map((step, i) => (
              <li key={step} className="flex items-baseline gap-3">
                <span className="font-mono text-[0.8125rem] text-ink-brand">
                  {String(i + 1).padStart(2, "0")}
                </span>
                {step}
              </li>
            ))}
          </ol>
        </div>
        <div
          aria-hidden
          className="flex min-w-0 flex-col gap-3.5 rounded-card border border-ink-line bg-ink-surface p-5 text-sm"
        >
          <div className="flex justify-between">
            <b>Umzug von Shopify</b>
            <span className="text-ink-muted">läuft</span>
          </div>
          {[
            ["Artikel", undefined, "128/128"],
            ["Bilder", "0.6s", "412/412"],
            ["Kunden", "1.2s", "356/356"],
          ].map(([label, delay, count]) => (
            <div
              key={label}
              className="grid grid-cols-[70px_1fr_56px] items-center gap-3 sm:grid-cols-[110px_1fr_70px]"
            >
              <span>{label}</span>
              <Bar ink delay={delay} />
              <span className="font-mono text-ink-muted">{count}</span>
            </div>
          ))}
          <div className="flex flex-col gap-1.5 overflow-x-auto border-t border-ink-line pt-3 font-mono text-xs text-ink-muted">
            {REDIRECTS.map(([from, to]) => (
              <span key={from} className="whitespace-nowrap">
                {from} <b className="font-medium text-ink-brand">→ 301</b> {to}
              </span>
            ))}
          </div>
        </div>
      </div>
    </Section>
  );
}
