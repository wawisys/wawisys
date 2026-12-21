import type { Address, ArchiveInput, ArchiveLine } from "@wawisys/db";
import type { PlentyClient } from "./plenty.js";
import type { ArchivePage } from "./weclapp-archive.js";

/*
 * Archiv aus plentyONE (Phase I, Sprint I3): Aufträge (Typ 1) mit ihren Rechnungen als
 * Dokumenten und Gutschriften (Auftragstyp 4). Nach bestem Wissen über die REST-API gebaut – die
 * Referenz ist öffentlich nicht lesbar (Len, 21.12.: beim ersten echten Umzug abgleichen). Die
 * Abbildung liest tolerant. Beträge in plentyONE sind brutto; maßgeblich ist die Systemwährung.
 */

/** Auftragstypen in plentyONE */
const SALES_ORDER = 1;
const CREDIT_NOTE = 4;
/** Positionstyp „Bundle-Bestandteil“ (Preis steht am Bundle) */
const BUNDLE_COMPONENT = 3;
/** Adress-Rollen: 1 Rechnung, 2 Lieferung; Adress-Option 5 = E-Mail */
const BILLING = 1;
const DELIVERY = 2;
const EMAIL_OPTION = 5;

export interface PlentyAmount {
  isSystemCurrency?: boolean;
  currency?: string;
  grossTotal?: number | string;
  netTotal?: number | string;
  vatTotal?: number | string;
  priceGross?: number | string;
}

export interface PlentyOrderAddress {
  id: number;
  name1?: string;
  name2?: string;
  name3?: string;
  address1?: string;
  address2?: string;
  address3?: string;
  postalCode?: string;
  town?: string;
  countryId?: number;
  options?: { typeId?: number; value?: string }[];
  pivot?: { typeId?: number };
}

export interface PlentyDocument {
  id: number;
  type?: string;
  number?: string | number;
  numberWithPrefix?: string;
  createdAt?: string;
  displayDate?: string;
}

export interface PlentyOrder {
  id: number;
  typeId?: number;
  statusId?: number;
  statusName?: string;
  createdAt?: string;
  amounts?: PlentyAmount[];
  orderItems?: {
    typeId?: number;
    orderItemName?: string;
    quantity?: number | string;
    vatRate?: number | string;
    amounts?: PlentyAmount[];
    variation?: { number?: string };
  }[];
  addresses?: PlentyOrderAddress[];
  addressRelations?: { typeId?: number; addressId?: number }[];
  relations?: { referenceType?: string; referenceId?: number; relation?: string }[];
  orderReferences?: { originOrderId?: number; referenceType?: string }[];
  documents?: PlentyDocument[];
}

const num = (value: number | string | undefined): number | null => {
  if (value === undefined || value === null || value === "") return null;
  const n = typeof value === "number" ? value : Number.parseFloat(value);
  return Number.isFinite(n) ? n : null;
};
const cents = (value: number | string | undefined) => {
  const n = num(value);
  return n === null ? null : Math.round(n * 100);
};

/** ISO-Zeitpunkt → JJJJ-MM-TT (Berliner Tag) */
export function plentyDate(value: string | undefined): string | null {
  if (!value) return null;
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleDateString("sv-SE", { timeZone: "Europe/Berlin" });
}

const systemAmount = (amounts: PlentyAmount[] | undefined) =>
  amounts?.find((a) => a.isSystemCurrency) ?? amounts?.[0];

function addressByRole(order: PlentyOrder, role: number): PlentyOrderAddress | undefined {
  const relation = order.addressRelations?.find((r) => r.typeId === role);
  if (relation) return order.addresses?.find((a) => a.id === relation.addressId);
  return order.addresses?.find((a) => a.pivot?.typeId === role);
}

function address(
  a: PlentyOrderAddress | undefined,
  countries: Map<number, string>,
): Address | null {
  if (!a) return null;
  const name = [a.name2, a.name3].filter(Boolean).join(" ").trim();
  // address1 Straße, address2 Hausnummer (Standard in plentyONE)
  const street = [a.address1, a.address2].filter(Boolean).join(" ").trim();
  if (!name && !a.name1 && !street) return null;
  return {
    name: name || a.name1 || "",
    ...(a.name1 && name ? { company: a.name1 } : {}),
    street,
    ...(a.address3 ? { street2: a.address3 } : {}),
    postalCode: a.postalCode ?? "",
    city: a.town ?? "",
    country: (a.countryId !== undefined && countries.get(a.countryId)) || "DE",
  };
}

function partyName(a: PlentyOrderAddress | undefined): string {
  if (!a) return "";
  return a.name1?.trim() || [a.name2, a.name3].filter(Boolean).join(" ").trim();
}

function lines(order: PlentyOrder): ArchiveLine[] {
  return (order.orderItems ?? [])
    .filter((item) => item.typeId !== BUNDLE_COMPONENT)
    .map((item) => {
      const quantity = num(item.quantity) ?? 1;
      const unit = cents(systemAmount(item.amounts)?.priceGross) ?? 0;
      return {
        sku: item.variation?.number || null,
        title: item.orderItemName?.trim() || "Position",
        quantity,
        unitPrice: unit,
        total: Math.round(unit * quantity),
        taxRate: num(item.vatRate),
      };
    });
}

/** Gemeinsamer Teil aller Belege eines Auftrags */
function base(order: PlentyOrder, countries: Map<number, string>) {
  const billing = addressByRole(order, BILLING) ?? order.addresses?.[0];
  const delivery = addressByRole(order, DELIVERY);
  const amount = systemAmount(order.amounts);
  const gross = cents(amount?.grossTotal);
  const net = cents(amount?.netTotal);
  const vat = cents(amount?.vatTotal);
  const email = [billing, delivery]
    .flatMap((a) => a?.options ?? [])
    .find((o) => o.typeId === EMAIL_OPTION && o.value?.includes("@"))?.value;
  return {
    source: "plenty" as const,
    status:
      order.statusName?.trim() ||
      (order.statusId !== undefined ? `Status ${order.statusId}` : null),
    customerRef: (() => {
      const contact = order.relations?.find((r) => r.referenceType === "contact");
      return contact?.referenceId !== undefined ? String(contact.referenceId) : null;
    })(),
    email: email?.trim().toLowerCase() ?? null,
    name: partyName(billing) || partyName(delivery),
    billingAddress: address(billing, countries),
    shippingAddress: address(delivery, countries),
    lines: lines(order),
    currency: amount?.currency || "EUR",
    totalGross: Math.abs(gross ?? 0),
    totalNet: net === null ? null : Math.abs(net),
    totalTax:
      vat === null
        ? gross !== null && net !== null
          ? Math.abs(gross - net)
          : null
        : Math.abs(vat),
  };
}

const docNumber = (doc: PlentyDocument) =>
  doc.numberWithPrefix?.trim() || (doc.number !== undefined ? String(doc.number) : String(doc.id));

export interface PlentyArchiveDocument {
  input: ArchiveInput;
  /** Dokument-ID für die PDF, falls es eins gibt */
  documentId: number | null;
}

/** Ein plentyONE-Auftrag ergibt den Auftrag und je Rechnung einen Beleg, eine Gutschrift einen */
export function mapPlentyOrder(
  order: PlentyOrder,
  countries: Map<number, string>,
): PlentyArchiveDocument[] {
  const date = plentyDate(order.createdAt);
  if (!date) return [];
  const common = base(order, countries);
  const documents = order.documents ?? [];
  if (order.typeId === CREDIT_NOTE) {
    const doc = documents.find((d) => d.type === "credit_note");
    const parent = order.orderReferences?.find((r) => r.referenceType === "parent")?.originOrderId;
    return [
      {
        input: {
          ...common,
          kind: "credit_note",
          externalId: String(order.id),
          number: doc ? docNumber(doc) : `Gutschrift ${order.id}`,
          date: (doc && plentyDate(doc.displayDate ?? doc.createdAt)) || date,
          orderRef: parent !== undefined ? String(parent) : null,
        },
        documentId: doc?.id ?? null,
      },
    ];
  }
  if (order.typeId !== undefined && order.typeId !== SALES_ORDER) return [];
  const confirmation = documents.find((d) => d.type === "order_confirmation");
  const result: PlentyArchiveDocument[] = [
    {
      input: {
        ...common,
        kind: "order",
        externalId: String(order.id),
        number: String(order.id),
        date,
        orderRef: null,
      },
      documentId: confirmation?.id ?? null,
    },
  ];
  for (const doc of documents.filter(
    (d) => d.type === "invoice" || d.type === "invoice_external",
  )) {
    result.push({
      input: {
        ...common,
        kind: "invoice",
        // Rechnungen sind in plentyONE Dokumente, keine eigenen Aufträge
        externalId: `document-${doc.id}`,
        number: docNumber(doc),
        date: plentyDate(doc.displayDate ?? doc.createdAt) || date,
        orderRef: String(order.id),
      },
      documentId: doc.id,
    });
  }
  return result;
}

/** Aufträge und Gutschriften im Zeitraum (Anlagedatum), seitenweise */
export async function* plentyArchive(
  client: PlentyClient,
  period: { from: string; to: string },
): AsyncGenerator<ArchivePage> {
  const countries = await client.countries().catch(() => new Map<number, string>());
  for (const typeId of [SALES_ORDER, CREDIT_NOTE]) {
    for await (const page of client.pages<PlentyOrder>("orders", {
      typeId,
      createdAtFrom: `${period.from}T00:00:00+01:00`,
      createdAtTo: `${period.to}T23:59:59+01:00`,
      with: "addresses,documents,orderItems.variation",
    })) {
      const mapped = page.flatMap((o) => mapPlentyOrder(o, countries));
      const documentIds = new Map(
        mapped.map((m) => [`${m.input.kind}:${m.input.externalId}`, m.documentId]),
      );
      yield {
        documents: mapped.map((m) => m.input),
        pdf: async (doc) => {
          const id = documentIds.get(`${doc.kind}:${doc.externalId}`);
          return id ? client.download(`orders/documents/downloads/${id}`) : null;
        },
      };
    }
  }
}
