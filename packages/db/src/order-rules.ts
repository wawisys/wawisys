/* Bestellungen ohne Datenbank: enthaltene Umsatzsteuer bei Bruttopreisen (Cent). */

/** Enthaltene Steuer eines Bruttobetrags, kaufmännisch gerundet: 119,00 € bei 19 % → 19,00 € */
export function includedTax(gross: number, rate: number): number {
  if (rate <= 0) return 0;
  return Math.round((gross * rate) / (100 + rate));
}

export interface TaxGroup {
  rate: number;
  /** Brutto inkl. anteiligem Versand, enthaltene Steuer und netto (Cent) */
  gross: number;
  tax: number;
  net: number;
}

/**
 * Beträge je Steuersatz über alle Zeilen. Der Versand wird anteilig wie die Waren besteuert
 * (Nebenleistung folgt der Hauptleistung) – aufgeteilt nach dem Anteil der Sätze am Warenwert.
 * Grundlage für die Steuer der Bestellung und die Aufschlüsselung auf der Rechnung.
 */
export function taxGroups(
  lines: { lineTotal: number; taxRate: number }[],
  shipping: number,
): TaxGroup[] {
  const byRate = new Map<number, number>();
  for (const l of lines) byRate.set(l.taxRate, (byRate.get(l.taxRate) ?? 0) + l.lineTotal);
  const goods = [...byRate.values()].reduce((a, b) => a + b, 0);
  let shippingLeft = shipping;
  const rates = [...byRate.entries()].sort((a, b) => b[1] - a[1]);
  return rates.map(([rate, amount], i) => {
    // Rundungsrest landet beim letzten Satz, damit die Summe stimmt
    const shippingPart =
      i === rates.length - 1
        ? shippingLeft
        : goods > 0
          ? Math.round((shipping * amount) / goods)
          : 0;
    shippingLeft -= shippingPart;
    const gross = amount + shippingPart;
    const tax = includedTax(gross, rate);
    return { rate, gross, tax, net: gross - tax };
  });
}

/** Enthaltene Steuer je Satz, z. B. { "19": 797 }; Sätze mit 0 % fehlen */
export function taxBreakdown(
  lines: { lineTotal: number; taxRate: number }[],
  shipping: number,
): Record<string, number> {
  return Object.fromEntries(
    taxGroups(lines, shipping)
      .filter((g) => g.rate > 0)
      .map((g) => [String(g.rate), g.tax]),
  );
}
