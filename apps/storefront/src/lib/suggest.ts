/** Antwort von /suche/vorschlaege (Suchfeld) */
export interface SuggestResponse {
  /** Eingabe, zu der die Vorschläge gehören */
  q: string;
  /** Berichtigte Suche, wenn die Eingabe selbst nichts findet */
  corrected: string | null;
  total: number;
  items: {
    title: string;
    href: string;
    /** „ab 9,90 €“ */
    price: string;
    image: string | null;
    /** Passende Herstellernummer oder Gerätemodell */
    match: string | null;
  }[];
}
