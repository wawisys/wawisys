import { and, desc, eq, ilike, inArray, or, sql, type SQL } from "drizzle-orm";
import type { Tx } from "../client.js";
import { archivedDocuments, customers, importRefs, type ArchiveKind } from "../schema/index.js";

/* Archiv aus dem alten System (Phase I). Alle Funktionen erwarten withTenant. */

export type ArchivedDocument = typeof archivedDocuments.$inferSelect;

export type ArchiveInput = Omit<
  typeof archivedDocuments.$inferInsert,
  "id" | "tenantId" | "customerId" | "filePath" | "createdAt" | "updatedAt"
>;

export const ARCHIVE_KIND_LABELS: Record<ArchiveKind, string> = {
  order: "Auftrag",
  invoice: "Rechnung",
  credit_note: "Gutschrift",
};

export const ARCHIVE_PAGE_SIZE = 50;

/**
 * Belege anlegen oder aktualisieren (Quelle, Art, Fremd-ID). Den Kunden findet die Fremd-ID aus
 * dem Kunden-Umzug, sonst die E-Mail. Gibt je Beleg die ID und den bisherigen PDF-Pfad zurück.
 */
export async function upsertArchivedDocuments(
  tx: Tx,
  tenantId: string,
  inputs: ArchiveInput[],
): Promise<{ id: string; externalId: string; kind: ArchiveKind; filePath: string | null }[]> {
  if (inputs.length === 0) return [];
  const source = inputs[0]!.source;
  if (inputs.some((i) => i.source !== source)) throw new Error("Eine Quelle je Aufruf.");

  const refs = [...new Set(inputs.map((i) => i.customerRef).filter((r): r is string => !!r))];
  const byRef = new Map<string, string>();
  if (refs.length > 0) {
    const rows = await tx
      .select({ externalId: importRefs.externalId, internalId: importRefs.internalId })
      .from(importRefs)
      .innerJoin(customers, eq(customers.id, importRefs.internalId))
      .where(
        and(
          eq(importRefs.provider, source),
          eq(importRefs.kind, "customer"),
          inArray(importRefs.externalId, refs),
        ),
      );
    for (const r of rows) byRef.set(r.externalId, r.internalId);
  }
  const emails = [
    ...new Set(inputs.map((i) => i.email?.trim().toLowerCase()).filter((e): e is string => !!e)),
  ];
  const byEmail = new Map<string, string>();
  if (emails.length > 0) {
    const rows = await tx
      .select({ id: customers.id, email: customers.email })
      .from(customers)
      .where(inArray(customers.email, emails));
    for (const r of rows) if (r.email) byEmail.set(r.email, r.id);
  }

  const values = inputs.map((input) => {
    const email = input.email?.trim().toLowerCase() || null;
    return {
      ...input,
      tenantId,
      email,
      customerId:
        (input.customerRef ? byRef.get(input.customerRef) : undefined) ??
        (email ? byEmail.get(email) : undefined) ??
        null,
    };
  });
  return tx
    .insert(archivedDocuments)
    .values(values)
    .onConflictDoUpdate({
      target: [
        archivedDocuments.tenantId,
        archivedDocuments.source,
        archivedDocuments.kind,
        archivedDocuments.externalId,
      ],
      set: {
        number: sql`excluded.number`,
        date: sql`excluded.date`,
        status: sql`excluded.status`,
        orderRef: sql`excluded.order_ref`,
        customerRef: sql`excluded.customer_ref`,
        customerId: sql`excluded.customer_id`,
        email: sql`excluded.email`,
        name: sql`excluded.name`,
        billingAddress: sql`excluded.billing_address`,
        shippingAddress: sql`excluded.shipping_address`,
        lines: sql`excluded.lines`,
        currency: sql`excluded.currency`,
        totalGross: sql`excluded.total_gross`,
        totalNet: sql`excluded.total_net`,
        totalTax: sql`excluded.total_tax`,
        updatedAt: sql`now()`,
      },
    })
    .returning({
      id: archivedDocuments.id,
      externalId: archivedDocuments.externalId,
      kind: archivedDocuments.kind,
      filePath: archivedDocuments.filePath,
    });
}

export async function setArchivedFile(tx: Tx, id: string, filePath: string): Promise<void> {
  await tx.update(archivedDocuments).set({ filePath }).where(eq(archivedDocuments.id, id));
}

/** Suche nach Nummer, Name oder E-Mail; neueste zuerst, seitenweise */
export async function listArchivedDocuments(
  tx: Tx,
  options: { query?: string; kind?: ArchiveKind; page?: number } = {},
): Promise<{ items: ArchivedDocument[]; total: number }> {
  const filters: SQL[] = [];
  const term = options.query?.trim();
  if (term) {
    const like = `%${term.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
    filters.push(
      or(
        ilike(archivedDocuments.number, like),
        ilike(archivedDocuments.name, like),
        ilike(archivedDocuments.email, like),
      )!,
    );
  }
  if (options.kind) filters.push(eq(archivedDocuments.kind, options.kind));
  const where = filters.length > 0 ? and(...filters) : undefined;
  const page = Math.max(1, options.page ?? 1);
  // ID als letzter Schlüssel: dieselbe Nummer kann aus mehreren Quellen oder Belegarten kommen
  const [items, [count]] = await Promise.all([
    tx
      .select()
      .from(archivedDocuments)
      .where(where)
      .orderBy(
        desc(archivedDocuments.date),
        desc(archivedDocuments.number),
        desc(archivedDocuments.id),
      )
      .limit(ARCHIVE_PAGE_SIZE)
      .offset((page - 1) * ARCHIVE_PAGE_SIZE),
    tx
      .select({ n: sql<number>`count(*)::int` })
      .from(archivedDocuments)
      .where(where),
  ]);
  return { items, total: count?.n ?? 0 };
}

/** Beleg mit den zugehörigen: beim Auftrag seine Rechnungen, bei der Rechnung ihr Auftrag */
export async function getArchivedDocument(
  tx: Tx,
  id: string,
): Promise<{ document: ArchivedDocument; related: ArchivedDocument[] } | null> {
  const [document] = await tx.select().from(archivedDocuments).where(eq(archivedDocuments.id, id));
  if (!document) return null;
  const sameSource = eq(archivedDocuments.source, document.source);
  const conditions: SQL[] = [];
  if (document.kind === "order") {
    conditions.push(and(sameSource, eq(archivedDocuments.orderRef, document.externalId))!);
  } else if (document.orderRef) {
    conditions.push(
      and(
        sameSource,
        or(
          and(
            eq(archivedDocuments.kind, "order"),
            eq(archivedDocuments.externalId, document.orderRef),
          ),
          and(
            eq(archivedDocuments.orderRef, document.orderRef),
            sql`${archivedDocuments.id} <> ${document.id}`,
          ),
        ),
      )!,
    );
  }
  const related =
    conditions.length > 0
      ? await tx
          .select()
          .from(archivedDocuments)
          .where(conditions[0])
          .orderBy(archivedDocuments.date)
      : [];
  return { document, related };
}

/** Frühere Bestellungen eines Kunden (nur Aufträge, sonst stünde alles doppelt) */
export async function archivedOrdersForCustomer(
  tx: Tx,
  customerId: string,
  limit = 20,
): Promise<{ items: ArchivedDocument[]; total: number }> {
  const where = and(
    eq(archivedDocuments.customerId, customerId),
    eq(archivedDocuments.kind, "order"),
  );
  const [items, [count]] = await Promise.all([
    tx
      .select()
      .from(archivedDocuments)
      .where(where)
      .orderBy(desc(archivedDocuments.date))
      .limit(limit),
    tx
      .select({ n: sql<number>`count(*)::int` })
      .from(archivedDocuments)
      .where(where),
  ]);
  return { items, total: count?.n ?? 0 };
}

/** Gibt es überhaupt ein Archiv? (Reiter nur dann zeigen) */
export async function hasArchive(tx: Tx): Promise<boolean> {
  const [row] = await tx.select({ id: archivedDocuments.id }).from(archivedDocuments).limit(1);
  return !!row;
}
