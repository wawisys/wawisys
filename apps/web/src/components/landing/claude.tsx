import { Heading, Section, Ticks } from "./parts";

export function Claude() {
  return (
    <Section id="claude">
      <div className="grid items-center gap-10 lg:grid-cols-[1fr_1.1fr]">
        <div>
          <Heading
            title="Frag deinen Shop einfach"
            lead="Verbinde wawisys mit Claude und arbeite per Chat: Texte schreiben, Bestand prüfen, Bestellungen abarbeiten. Claude darf nie mehr als du selbst – und stimmt Änderungen vorher mit dir ab."
          />
          <div className="-mt-5">
            <Ticks
              items={[
                "Optional: aus, bis du es einschaltest",
                "Anmeldung per OAuth, Zugriff jederzeit trennbar",
                "Für claude.ai, Claude Desktop und Claude Code",
              ]}
            />
          </div>
        </div>
        <div
          aria-hidden
          className="flex flex-col gap-3 rounded-card border border-border bg-surface p-4.5 text-sm"
        >
          <div className="max-w-[85%] self-end rounded-[14px_14px_4px_14px] border border-border bg-surface-2 px-3.5 py-2.5">
            Welche Artikel laufen diese Woche leer?
          </div>
          <div className="self-start rounded-lg border border-dashed border-border px-2.5 py-1.5 font-mono text-xs text-muted">
            wawisys_low_stock · nur lesen
          </div>
          <div className="max-w-[92%]">
            Zwei Artikel liegen unter dem Mindestbestand:
            <table className="mt-2 w-full border-collapse text-[0.8125rem]">
              <tbody>
                {[
                  ["Merino-Mütze Petrol", "3 Stk."],
                  ["Leinenschal Sand", "1 Stk."],
                ].map(([name, qty]) => (
                  <tr key={name} className="border-b border-border">
                    <td className="px-1 py-1.5">{name}</td>
                    <td className="px-1 py-1.5 text-right font-mono">{qty}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="typing mt-2">Soll ich einen Wareneingang vormerken</p>
          </div>
        </div>
      </div>
    </Section>
  );
}
