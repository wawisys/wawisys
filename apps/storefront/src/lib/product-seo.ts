/*
 * Angaben der Produktseite für Suchmaschinen (schema.org Product).
 */

/** Kurzbeschreibung für Suchmaschinen: erste 160 Zeichen ohne Zeilenumbrüche */
export function summary(text: string): string {
  const plain = text.replace(/\s+/g, " ").trim();
  return plain.length > 160 ? `${plain.slice(0, 157)}…` : plain;
}

/** Marke des Herstellers. Ohne Angabe fehlt sie – der Shopname wäre bei Handelsware falsch. */
export function productBrand(brand: string) {
  return brand ? { brand: { "@type": "Brand", name: brand } } : {};
}

/**
 * OE-Vergleichsnummern als eigene Eigenschaft. Nicht als `mpn`: Das wäre die Nummer des Artikels
 * selbst und bei Nachbauteilen falsch.
 */
export function productPartNumbers(numbers: string[]) {
  return numbers.length > 0
    ? {
        additionalProperty: numbers.map((value) => ({
          "@type": "PropertyValue",
          name: "OE-Vergleichsnummer",
          value,
        })),
      }
    : {};
}

const euro = (cents: number) => (cents / 100).toFixed(2);

/** Ein Preis = Offer, mehrere Varianten = Preisspanne als AggregateOffer (Preise in Cent) */
export function productOffers(input: {
  prices: number[];
  inStock: boolean;
  url: string;
  /** Befristeter Rabatt (Sprint M19): letzter Tag des Rabattpreises (JJJJ-MM-TT) */
  priceValidUntil?: string | null;
}) {
  const { prices, inStock, url, priceValidUntil } = input;
  const common = {
    priceCurrency: "EUR",
    availability: inStock ? "https://schema.org/InStock" : "https://schema.org/OutOfStock",
    url,
    ...(priceValidUntil ? { priceValidUntil } : {}),
  };
  if (prices.length === 1) return { "@type": "Offer", price: euro(prices[0]!), ...common };
  return {
    "@type": "AggregateOffer",
    lowPrice: euro(Math.min(...prices)),
    highPrice: euro(Math.max(...prices)),
    offerCount: prices.length,
    ...common,
  };
}
