import { normalizeHeader } from "./fields.js";

/*
 * Bewertungs-Umzug (Sprint R3, Schritt 3): Zielfelder und Spalten-Vorschläge für Exporte aus
 * Judge.me, Shopify Product Reviews und WooCommerce. Ohne Abhängigkeiten, damit das Formular im
 * Browser dieselbe Liste nutzt.
 */

export const REVIEW_SOURCES = {
  judgeme: "Judge.me",
  shopify: "Shopify Product Reviews",
  woocommerce: "WooCommerce",
} as const;

export type ReviewSource = keyof typeof REVIEW_SOURCES;

export const REVIEW_IMPORT_FIELDS = {
  rating: { label: "Sterne (1–5)", hint: "Pflicht." },
  body: { label: "Text", hint: "Pflicht." },
  title: { label: "Überschrift" },
  name: { label: "Name", hint: "Im Shop gekürzt („Erika M.“)." },
  email: { label: "E-Mail", hint: "Nie öffentlich; ohne Adresse bleibt die Bewertung anonym." },
  date: { label: "Datum", hint: "Bleibt erhalten, z. B. 2024-05-01 oder 01.05.2024." },
  handle: {
    label: "Artikel-Handle",
    hint: "Adresse des Artikels beim alten Shop, z. B. merino-schal.",
  },
  sku: { label: "SKU" },
  productId: {
    label: "Artikel-Nummer beim alten Shop",
    hint: "Greift für Artikel, die per Shop-Umzug kamen.",
  },
  productTitle: { label: "Artikel (Titel)", hint: "Nur, wenn nichts anderes passt." },
  status: { label: "Status", hint: "Spam wird verborgen, nicht freigegebene warten auf Prüfung." },
  verified: { label: "Verifizierter Kauf", hint: "Nur, wenn die Quelle es mitliefert." },
  reply: { label: "Antwort des Shops" },
  replyDate: { label: "Antwort – Datum" },
  pictures: { label: "Foto-Adressen", hint: "Mehrere durch Komma getrennt." },
  id: {
    label: "Bewertungs-Nummer",
    hint: "Verhindert doppelten Import; ohne Nummer zählt der Inhalt.",
  },
  parentId: {
    label: "Antwort auf (Nummer)",
    hint: "WooCommerce: Zeilen mit Eltern-Nummer sind Antworten des Shops.",
  },
} as const;

export type ReviewImportField = keyof typeof REVIEW_IMPORT_FIELDS;
/** Zielfeld → Spaltenindex in der Datei */
export type ReviewImportMapping = Partial<Record<ReviewImportField, number>>;

/** Bekannte Spaltennamen (normalisiert) der drei Quellen und deutscher Tabellen */
const ALIASES: Record<ReviewImportField, string[]> = {
  rating: ["rating", "reviewscore", "score", "stars", "sterne", "bewertung"],
  body: ["body", "commentcontent", "content", "review", "reviewbody", "text", "inhalt"],
  title: ["title", "reviewtitle", "überschrift", "titel"],
  name: ["reviewername", "author", "commentauthor", "name", "displayname"],
  email: ["revieweremail", "email", "commentauthoremail", "authoremail", "mail"],
  date: ["reviewdate", "createdat", "commentdate", "date", "datum"],
  handle: ["producthandle", "handle", "productslug", "slug"],
  sku: ["productsku", "sku", "artikelnummer"],
  productId: ["productid", "commentpostid", "postid", "externalid"],
  productTitle: ["producttitle", "productname", "product", "artikel"],
  status: ["curated", "state", "commentapproved", "status", "published"],
  verified: ["verified", "verifiedpurchase", "verifiedbuyer", "verifiziert"],
  reply: ["reply", "shopreply", "response", "antwort"],
  replyDate: ["replydate", "repliedat", "responsedate"],
  pictures: ["pictureurls", "pictures", "photos", "images", "imageurls", "reviewimages", "fotos"],
  id: ["id", "reviewid", "commentid"],
  parentId: ["commentparent", "parentid", "parent"],
};

/** Typische Spalten je Quelle – erkennt, woher die Datei stammt */
const MARKERS: Record<ReviewSource, string[]> = {
  judgeme: ["curated", "pictureurls", "reviewername", "metaobjecthandle"],
  woocommerce: ["commentpostid", "commentapproved", "commentauthoremail", "commentid"],
  shopify: ["state", "author", "repliedat"],
};

export function detectReviewSource(headers: string[]): ReviewSource | null {
  const normalized = new Set(headers.map(normalizeHeader));
  for (const [source, markers] of Object.entries(MARKERS) as [ReviewSource, string[]][]) {
    if (markers.some((m) => normalized.has(m))) return source;
  }
  return null;
}

/** Zuordnung vorschlagen; jede Spalte höchstens einmal, Reihenfolge der Aliase zählt. */
export function suggestReviewMapping(headers: string[]): ReviewImportMapping {
  const normalized = headers.map(normalizeHeader);
  const used = new Set<number>();
  const mapping: ReviewImportMapping = {};
  for (const [field, aliases] of Object.entries(ALIASES) as [ReviewImportField, string[]][]) {
    for (const alias of aliases) {
      const index = normalized.findIndex((h, i) => !used.has(i) && h === alias);
      if (index >= 0) {
        mapping[field] = index;
        used.add(index);
        break;
      }
    }
  }
  return mapping;
}

/** Fehlt eine Pflichtspalte? Dann die Meldung, sonst null */
export function missingReviewColumn(mapping: ReviewImportMapping): string | null {
  if (mapping.rating === undefined) return "Bitte die Spalte mit den Sternen zuordnen.";
  if (mapping.body === undefined) return "Bitte die Spalte mit dem Text zuordnen.";
  if (
    mapping.handle === undefined &&
    mapping.sku === undefined &&
    mapping.productId === undefined &&
    mapping.productTitle === undefined
  )
    return "Bitte eine Spalte für den Artikel zuordnen (Handle, SKU, Nummer oder Titel).";
  return null;
}
