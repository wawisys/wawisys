import { formatPrice } from "@wawisys/db/catalog";

/** „19,90 €“ oder „ab 19,90 €“ bei Preisspannen */
export function Price({ min, max, className }: { min: number; max?: number; className?: string }) {
  return (
    <span className={className}>
      {max !== undefined && max > min ? "ab " : ""}
      {formatPrice(min)}
    </span>
  );
}

/** Pflichthinweis nach PAngV bzw. für Kleinunternehmer (§ 19 UStG) */
export function TaxNote({ smallBusiness }: { smallBusiness: boolean }) {
  return (
    <span>
      {smallBusiness ? "Gemäß § 19 UStG wird keine Umsatzsteuer berechnet" : "inkl. MwSt."}, zzgl.
      Versandkosten
    </span>
  );
}
