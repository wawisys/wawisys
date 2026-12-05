import { normalizeHeader } from "./fields.js";

/*
 * Abo-Umzug (Sprint S9, Schritt 4): Zielfelder und Spalten-Vorschläge für Exporte aus Seal,
 * Recharge, Appstle und Stripe. Ohne Abhängigkeiten, damit das Formular im Browser dieselbe Liste
 * nutzt.
 */

export const SUBSCRIPTION_SOURCES = {
  seal: "Seal Subscriptions",
  recharge: "Recharge",
  appstle: "Appstle",
  stripe: "Stripe",
} as const;

export type SubscriptionSource = keyof typeof SUBSCRIPTION_SOURCES;

export const SUBSCRIPTION_FIELDS = {
  id: {
    label: "Abo-Nummer bei der Quelle",
    hint: "Zeilen mit gleicher Nummer werden ein Abo mit mehreren Positionen. Pflicht.",
  },
  status: {
    label: "Status",
    hint: "Laufend und pausiert ziehen um, beendete werden übersprungen.",
  },
  email: { label: "E-Mail", hint: "Pflicht." },
  name: { label: "Name" },
  firstName: { label: "Vorname" },
  lastName: { label: "Nachname" },
  company: { label: "Firma" },
  street: { label: "Straße und Hausnummer", hint: "Ohne Adresse gilt die des Kunden in wawisys." },
  street2: { label: "Adresszusatz" },
  postalCode: { label: "Postleitzahl" },
  city: { label: "Ort" },
  country: { label: "Land", hint: "Ländercode (DE) oder Name, Standard DE" },
  nextDate: { label: "Nächste Lieferung", hint: "Pflicht bei laufenden Abos." },
  startedAt: { label: "Abgeschlossen am", hint: "Für die Auswertung (Bindung nach Startmonat)." },
  intervalUnit: { label: "Intervall", hint: "z. B. month, Wochen oder „alle 2 Wochen“" },
  intervalCount: { label: "Intervall – Anzahl", hint: "Standard 1" },
  sku: { label: "SKU", hint: "Pflicht, wenn keine Artikel-Spalte zugeordnet ist." },
  product: { label: "Artikel (Titel)", hint: "Nur für Artikel ohne Varianten, z. B. aus Stripe." },
  quantity: { label: "Menge", hint: "Standard 1" },
  price: {
    label: "Preis je Stück",
    hint: "Was der Kunde bisher zahlt (brutto). Ohne Preis gilt der Abo-Plan in wawisys.",
  },
  mollieCustomerId: { label: "Mollie-Kunde (cst_…)" },
  mollieMandateId: { label: "Mollie-Mandat (mdt_…)", hint: "Mit Mandat wird gleich abgebucht." },
} as const;

export type SubscriptionField = keyof typeof SUBSCRIPTION_FIELDS;
/** Zielfeld → Spaltenindex in der Datei */
export type SubscriptionMapping = Partial<Record<SubscriptionField, number>>;

/** Bekannte Spaltennamen (normalisiert) der vier Quellen und deutscher Tabellen */
const ALIASES: Record<SubscriptionField, string[]> = {
  id: [
    "subscriptionid",
    "contractid",
    "id",
    "aboid",
    "abonummer",
    "abo",
    "subscription",
    "subscriptioncontractid",
  ],
  status: ["status", "subscriptionstatus", "abostatus"],
  email: ["customeremail", "email", "emailaddress", "mail", "kundenemail"],
  name: ["customername", "name", "shippingname", "kunde", "kundenname"],
  firstName: [
    "shippingfirstname",
    "firstname",
    "customerfirstname",
    "vorname",
    "shippingaddressfirstname",
  ],
  lastName: [
    "shippinglastname",
    "lastname",
    "customerlastname",
    "nachname",
    "shippingaddresslastname",
  ],
  company: ["shippingcompany", "company", "firma", "shippingaddresscompany"],
  street: [
    "shippingaddress1",
    "shippingaddressaddress1",
    "address1",
    "shippingstreet",
    "street",
    "straße",
    "strasse",
    "adresse",
  ],
  street2: ["shippingaddress2", "shippingaddressaddress2", "address2", "adresszusatz"],
  postalCode: [
    "shippingzip",
    "shippingaddresszip",
    "shippingpostalcode",
    "zip",
    "postalcode",
    "plz",
    "postleitzahl",
  ],
  city: ["shippingcity", "shippingaddresscity", "city", "ort", "stadt"],
  country: [
    "shippingcountrycode",
    "shippingaddresscountrycode",
    "shippingcountry",
    "countrycode",
    "country",
    "land",
  ],
  nextDate: [
    "nextchargescheduledat",
    "nextbillingdate",
    "nextorderdate",
    "nextdeliverydate",
    "nextchargedate",
    "currentperiodendutc",
    "currentperiodend",
    "nächstelieferung",
    "naechstelieferung",
  ],
  startedAt: ["createdat", "createdutc", "startutc", "startdate", "created", "abgeschlossenam"],
  intervalUnit: [
    "orderintervalunit",
    "deliverypolicyinterval",
    "billingpolicyinterval",
    "billinginterval",
    "deliveryinterval",
    "planinterval",
    "interval",
    "intervall",
  ],
  intervalCount: [
    "orderintervalfrequency",
    "deliverypolicyintervalcount",
    "billingpolicyintervalcount",
    "billingintervalcount",
    "billingintervalfrequency",
    "deliveryintervalcount",
    "planintervalcount",
    "intervalcount",
    "intervallanzahl",
  ],
  sku: ["sku", "variantsku", "lineitemsku", "artikelnummer"],
  product: [
    "producttitle",
    "product",
    "productname",
    "planname",
    "plan",
    "artikel",
    "lineitemtitle",
  ],
  quantity: ["quantity", "lineitemquantity", "menge", "anzahl"],
  price: ["price", "lineitemprice", "recurringprice", "amount", "preis", "unitprice"],
  mollieCustomerId: ["molliecustomerid", "molliecustomer", "molliekunde"],
  mollieMandateId: ["molliemandateid", "molliemandate", "molliemandat", "mandateid"],
};

/** Typische Spalten je Quelle – erkennt, woher die Datei stammt */
const MARKERS: Record<SubscriptionSource, string[]> = {
  recharge: ["nextchargescheduledat", "orderintervalunit", "chargeintervalfrequency"],
  appstle: ["billingpolicyinterval", "contractid", "deliverypolicyinterval"],
  stripe: ["currentperiodendutc", "currentperiodstartutc", "cancelatperiodend"],
  seal: ["nextorderdate", "billingintervalfrequency", "sealsubscriptionid"],
};

export function detectSubscriptionSource(headers: string[]): SubscriptionSource | null {
  const normalized = new Set(headers.map(normalizeHeader));
  for (const [source, markers] of Object.entries(MARKERS) as [SubscriptionSource, string[]][]) {
    if (markers.some((m) => normalized.has(m))) return source;
  }
  return null;
}

/** Zuordnung vorschlagen; jede Spalte höchstens einmal, Reihenfolge der Aliase zählt. */
export function suggestSubscriptionMapping(headers: string[]): SubscriptionMapping {
  const normalized = headers.map(normalizeHeader);
  const used = new Set<number>();
  const mapping: SubscriptionMapping = {};
  for (const [field, aliases] of Object.entries(ALIASES) as [SubscriptionField, string[]][]) {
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
