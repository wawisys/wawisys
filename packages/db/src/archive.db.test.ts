import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb, withTenant } from "./client.js";
import { runMigrations } from "./migrations.js";
import {
  ARCHIVE_PAGE_SIZE,
  archivedOrdersForCustomer,
  getArchivedDocument,
  hasArchive,
  listArchivedDocuments,
  setArchivedFile,
  upsertArchivedDocuments,
  type ArchiveInput,
} from "./queries/archive.js";
import { createCustomer } from "./queries/customers.js";
import { createTenant } from "./queries/tenants.js";
import { archivedDocuments, importRefs, tenants, user } from "./schema/index.js";

/* Archiv aus dem alten System (Phase I) gegen wawisys_test, als App-Rolle. */
const owner = createDb(
  process.env.TEST_MIGRATION_DATABASE_URL ??
    "postgres://wawisys_owner:wawisys_owner@localhost:5462/wawisys_test",
  { max: 1 },
);
const app = createDb(
  process.env.TEST_DATABASE_URL ?? "postgres://wawisys_app:wawisys_app@localhost:5462/wawisys_test",
  { max: 4 },
);
const run = randomUUID().slice(0, 8);
let tenant = "";
let other = "";
let anna = "";
let bert = "";

async function makeTenant(label: string) {
  const id = randomUUID();
  await app.insert(user).values({ id, name: label, email: `${label}-${run}@wawisys.test` });
  return createTenant(app, { ownerUserId: id, companyName: label, slug: `${label}-${run}` });
}

const customer = (email: string, lastName: string) => ({
  email,
  firstName: "",
  lastName,
  company: null,
  phone: null,
  billingAddress: null,
  shippingAddress: null,
  note: "",
});

const doc = (over: Partial<ArchiveInput>): ArchiveInput => ({
  source: "weclapp",
  kind: "order",
  externalId: "o-1",
  number: "AB-1001",
  date: "2024-05-03",
  status: "Versendet",
  orderRef: null,
  customerRef: "c-anna",
  email: null,
  name: "Anna Alt",
  billingAddress: null,
  shippingAddress: null,
  lines: [
    { sku: "PUL-M", title: "Pullover", quantity: 1, unitPrice: 8990, total: 8990, taxRate: 19 },
  ],
  currency: "EUR",
  totalGross: 8990,
  totalNet: 7555,
  totalTax: 1435,
  ...over,
});

beforeAll(async () => {
  await runMigrations(owner);
  tenant = await makeTenant("arc");
  other = await makeTenant("arc2");
  await withTenant(app, tenant, async (tx) => {
    anna = (await createCustomer(tx, tenant, customer(`anna-${run}@example.com`, "Alt"))).id;
    bert = (await createCustomer(tx, tenant, customer(`bert-${run}@example.com`, "Brot"))).id;
    await tx.insert(importRefs).values({
      tenantId: tenant,
      provider: "weclapp",
      kind: "customer",
      externalId: "c-anna",
      internalId: anna,
    });
  });
});

afterAll(async () => {
  await owner.delete(tenants).where(eq(tenants.id, tenant));
  await owner.delete(tenants).where(eq(tenants.id, other));
  await owner.delete(user).where(sql`${user.email} like ${`%-${run}@wawisys.test`}`);
  await owner.$client.end();
  await app.$client.end();
});

describe("Archiv", () => {
  it("legt an, ordnet Kunden zu (Fremd-ID, sonst E-Mail) und aktualisiert ohne Dubletten", async () => {
    const inputs = [
      doc({}),
      doc({
        kind: "invoice",
        externalId: "i-1",
        number: "RE-2024-17",
        orderRef: "o-1",
        date: "2024-05-04",
      }),
      doc({
        externalId: "o-2",
        number: "AB-1002",
        customerRef: "unbekannt",
        email: `BERT-${run}@example.com`,
        name: "Bert Brot",
        date: "2024-06-01",
      }),
    ];
    const first = await withTenant(app, tenant, (tx) =>
      upsertArchivedDocuments(tx, tenant, inputs),
    );
    expect(first).toHaveLength(3);
    await withTenant(app, tenant, (tx) => setArchivedFile(tx, first[1]!.id, "archive/x/i-1.pdf"));

    // Zweiter Lauf: Status geändert, PDF-Pfad bleibt
    const again = await withTenant(app, tenant, (tx) =>
      upsertArchivedDocuments(tx, tenant, [{ ...inputs[1]!, status: "Bezahlt" }]),
    );
    expect(again[0]!.id).toBe(first[1]!.id);
    expect(again[0]!.filePath).toBe("archive/x/i-1.pdf");

    const all = await withTenant(app, tenant, (tx) => listArchivedDocuments(tx));
    expect(all.total).toBe(3);
    const byNumber = new Map(all.items.map((d) => [d.number, d]));
    expect(byNumber.get("AB-1001")!.customerId).toBe(anna);
    expect(byNumber.get("AB-1002")!.customerId).toBe(bert);
    expect(byNumber.get("AB-1002")!.email).toBe(`bert-${run}@example.com`);
    expect(byNumber.get("RE-2024-17")!.status).toBe("Bezahlt");
  });

  it("sucht, zeigt zugehörige Belege und die Historie beim Kunden", async () => {
    const found = await withTenant(app, tenant, (tx) =>
      listArchivedDocuments(tx, { query: "brot" }),
    );
    expect(found.items.map((d) => d.number)).toEqual(["AB-1002"]);
    const invoices = await withTenant(app, tenant, (tx) =>
      listArchivedDocuments(tx, { kind: "invoice" }),
    );
    expect(invoices.items.map((d) => d.number)).toEqual(["RE-2024-17"]);
    // % und _ sind keine Platzhalter
    expect(
      (await withTenant(app, tenant, (tx) => listArchivedDocuments(tx, { query: "%" }))).total,
    ).toBe(0);

    const order = (
      await withTenant(app, tenant, (tx) => listArchivedDocuments(tx, { query: "AB-1001" }))
    ).items[0]!;
    const detail = await withTenant(app, tenant, (tx) => getArchivedDocument(tx, order.id));
    expect(detail!.related.map((d) => d.number)).toEqual(["RE-2024-17"]);
    const invoice = invoices.items[0]!;
    const back = await withTenant(app, tenant, (tx) => getArchivedDocument(tx, invoice.id));
    expect(back!.related.map((d) => d.number)).toEqual(["AB-1001"]);

    const history = await withTenant(app, tenant, (tx) => archivedOrdersForCustomer(tx, anna));
    expect(history.items.map((d) => d.number)).toEqual(["AB-1001"]);
    expect(history.total).toBe(1);
  });

  it("andere Firmen sehen nichts und können nichts schreiben", async () => {
    expect(await withTenant(app, other, (tx) => hasArchive(tx))).toBe(false);
    expect(await withTenant(app, tenant, (tx) => hasArchive(tx))).toBe(true);
    expect((await withTenant(app, other, (tx) => listArchivedDocuments(tx))).total).toBe(0);
    await expect(
      withTenant(app, other, (tx) =>
        upsertArchivedDocuments(tx, tenant, [doc({ externalId: "x" })]),
      ),
    ).rejects.toThrow();
  });

  it("Blättern: gleiches Datum und gleiche Nummer liefern jeden Beleg genau einmal", async () => {
    const paging = await makeTenant("arc-seiten");
    try {
      const sorted = Array.from({ length: ARCHIVE_PAGE_SIZE * 2 + 2 }, () => randomUUID())
        .sort()
        .reverse();
      // Gemischt schreiben: weder Tabelle noch Index (vor- oder rückwärts) passen zufällig zur ID
      const mixed = [...sorted.filter((_, i) => i % 2), ...sorted.filter((_, i) => i % 2 === 0)];
      const pages = await withTenant(app, paging, async (tx) => {
        await tx
          .insert(archivedDocuments)
          .values(mixed.map((id) => ({ ...doc({ externalId: id }), id, tenantId: paging })));
        const ids: string[] = [];
        for (let page = 1; page <= 3; page++)
          ids.push(...(await listArchivedDocuments(tx, { page })).items.map((d) => d.id));
        return ids;
      });
      expect(pages).toEqual(sorted);
    } finally {
      await owner.delete(tenants).where(eq(tenants.id, paging));
    }
  });
});
