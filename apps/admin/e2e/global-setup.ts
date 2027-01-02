import { existsSync, mkdirSync, rmSync } from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { chromium } from "@playwright/test";
import {
  addDays,
  berlinToday,
  bookStock,
  createDb,
  createTenant,
  defaultWarehouseId,
  getProduct,
  hashPassword,
  saveProduct,
  schema,
  withTenant,
} from "@wawisys/db";
import {
  ADMIN,
  AUTH_DIR,
  E2E_PASSWORD,
  E2E_MEMBER_PRODUCT,
  E2E_PRODUCT,
  E2E_PURCHASE,
  E2E_REORDER,
  E2E_BATCH_PRODUCT,
  E2E_AMAZON_PRODUCT,
  E2E_OTTO_PRODUCT,
  E2E_BLOCK_PRODUCT,
  E2E_EBAY_OLD,
  E2E_EBAY_PRODUCT,
  E2E_EBAY_SHIRT,
  E2E_RESTOCK_PRODUCT,
  E2E_TIER_PRODUCT,
  E2E_UNIT_PRICE_PRODUCT,
  E2E_SALE_PRODUCT,
  E2E_PROMOTION_PRODUCT,
  E2E_OFFER_BATCHES,
  E2E_OFFER_PRODUCT,
  E2E_AUTOMAT_BATCHES,
  E2E_MAIL_SERVER,
  E2E_AUTOMAT_PRODUCT,
  E2E_PRICE_PRODUCT,
  E2E_ASSEMBLY,
  E2E_ASSEMBLY_PARTS,
  E2E_SET,
  E2E_SET_PARTS,
  E2E_SET_SIZES,
  type E2eProduct,
  MAILPIT,
  OPERATOR,
  STATE,
  TESTFIRMA,
} from "./constants";
import { APP_URL, OWNER_URL, withOwner } from "./db";

/*
 * Testdaten für die Abnahmen im Browser: ein eigener Artikel im Demo-Shop (damit Bestand und
 * Bestellungen nur ihn treffen), ein Betreiber-Konto mit eigener Firma und eine Testfirma zum
 * Sperren. Danach melden sich Demo-Inhaber und Betreiber einmal an (storageState). Am Ende räumt
 * der Teardown alles mit „E2E“ bzw. e2e-…@wawisys.test wieder weg – auch Reste abgebrochener Läufe.
 */

/** Ablage der Verwaltung (STORAGE_DIR, lokal ../../storage von apps/admin aus) */
const STORAGE = path.resolve(import.meta.dirname, "..", process.env.STORAGE_DIR ?? "../../storage");

/** Alles entfernen, was die Browsertests im Demo-Shop und daneben angelegt haben */
export async function cleanup(): Promise<void> {
  await cleanupMails();
  const db = createDb(OWNER_URL, { max: 1 });
  const sql = db.$client;
  try {
    const [demo] = await sql<{ id: string }[]>`select id from tenants where slug = 'demo'`;
    if (demo) {
      const t = demo.id;
      const orders = sql`select id from orders where tenant_id = ${t} and email like 'e2e-%@wawisys.test'`;
      // Fotos der Bewertungen, Erinnerungs-Jobs und hochgeladene Import-Dateien liegen neben der DB
      // Fotos zu Bewertungen liegen je Artikel unter reviews/<Firma>/<Artikel>/
      const products = await sql<{ id: string }[]>`
        select id from products where tenant_id = ${t} and slug like 'e2e-%'`;
      for (const { id } of products)
        rmSync(path.join(STORAGE, "reviews", t, id), { recursive: true, force: true });
      await sql`delete from jobs where tenant_id = ${t} and status = 'queued'
        and payload->>'requestId' in
          (select id::text from review_requests where order_id in (${orders}))`;
      const imports = await sql<{ id: string; file: string | null }[]>`
        select id, payload->>'file' as file from jobs where tenant_id = ${t}
        and type = 'review_import' and payload::text like '%e2e-%@wawisys.test%'`;
      for (const { id, file } of imports) {
        if (file) rmSync(path.join(STORAGE, file), { force: true });
        await sql`delete from jobs where id = ${id}`;
      }
      const files = await sql<{ file_path: string }[]>`
        select file_path from invoices where order_id in (${orders})`;
      for (const { file_path } of files) rmSync(path.join(STORAGE, file_path), { force: true });
      // Rücksendungen (C8) vor den Gutschriften, Gutschriften vor den Rechnungen
      await sql`delete from order_return_items where return_id in
        (select id from order_returns where order_id in (${orders}))`;
      await sql`delete from order_returns where order_id in (${orders})`;
      await sql`delete from invoices where order_id in (${orders}) and kind = 'credit_note'`;
      await sql`delete from invoices where order_id in (${orders})`;
      await sql`delete from withdrawals where order_id in (${orders})`;
      await sql`delete from subscription_cycles where order_id in (${orders})`;
      const contracts = sql`select id from subscription_contracts
        where tenant_id = ${t} and email like 'e2e-%@wawisys.test'`;
      await sql`delete from jobs where tenant_id = ${t} and status = 'queued'
        and payload->>'contractId' in (select id::text from (${contracts}) c)`;
      await sql`delete from subscription_cancellations where tenant_id = ${t}
        and (contract_id in (${contracts}) or email like 'e2e-%@wawisys.test')`;
      await sql`delete from subscription_contracts where id in (${contracts})`;
      await sql`delete from subscription_portal_tokens where tenant_id = ${t} and email like 'e2e-%@wawisys.test'`;
      await sql`delete from subscription_portal_sessions where tenant_id = ${t} and email like 'e2e-%@wawisys.test'`;
      // KI Automat (automat.spec.ts): Automation des Demo-Shops samt Läufen und Protokoll – lokal
      // gibt es sonst keine, und ein Lauf je Woche würde den nächsten Testlauf sperren
      // Angebotsmail (Sprint 5): Aussendungen des Automaten, Test-Abonnenten, Test-Mailserver
      await sql`delete from newsletter_campaigns where tenant_id = ${t}
        and automation_campaign_id in (select id from campaigns where tenant_id = ${t})`;
      await sql`delete from newsletter_subscribers where tenant_id = ${t} and email like 'e2e-angebot-%'`;
      await sql`delete from mail_servers where tenant_id = ${t} and from_address = ${E2E_MAIL_SERVER.fromAddress}`;
      await sql`delete from automations where tenant_id = ${t}`;
      // Mail „Wieder da“ (wieder-da.spec.ts) ist von Haus aus aus; die Einträge hängen am Artikel
      await sql`update shops set restock_alerts = false where tenant_id = ${t}`;
      // Rabattaktionen (rabattaktion.spec.ts)
      await sql`delete from sale_promotions where tenant_id = ${t} and title like 'E2E%'`;
      // Archiv aus dem weclapp-Nachbau (archiv.spec.ts): Belege, PDFs, Verbindung, Jobs
      const archived = await sql<{ file_path: string | null }[]>`
        delete from archived_documents where tenant_id = ${t} and number like 'E2E-%'
        returning file_path`;
      for (const { file_path } of archived)
        if (file_path) rmSync(path.join(STORAGE, file_path), { force: true });
      await sql`delete from import_refs where tenant_id = ${t} and external_id like 'e2e-%'`;
      // Jobs nur, wenn die Verbindung vom Test stammt – eine echte weclapp-Verbindung bleibt unberührt
      const fake = sql`select 1 from import_sources where tenant_id = ${t}
        and provider = 'weclapp' and shop_domain like '%e2e-archiv%'`;
      await sql`delete from jobs where tenant_id = ${t} and type in ('archive_import', 'shop_import')
        and payload->>'provider' = 'weclapp' and exists (${fake})`;
      await sql`delete from import_sources where tenant_id = ${t} and shop_domain like '%e2e-archiv%'`;
      await sql`delete from orders where id in (${orders})`;
      await sql`delete from customers where tenant_id = ${t} and email like 'e2e-%@wawisys.test'`;
      // Kundengruppen der B2B-Tests (C12); ihre Kunden sind oben schon weg
      await sql`update customers set customer_group_id = null where customer_group_id in
        (select id from customer_groups where tenant_id = ${t} and name like 'E2E %')`;
      await sql`delete from customer_groups where tenant_id = ${t} and name like 'E2E %'`;
      await sql`delete from review_questions where tenant_id = ${t} and label like 'E2E%'`;
      await sql`delete from reviews where tenant_id = ${t} and email like 'e2e-%@wawisys.test'`;
      await sql`delete from discount_redemptions where discount_code_id in
        (select id from discount_codes where tenant_id = ${t} and code like 'E2E%')`;
      await sql`delete from discount_codes where tenant_id = ${t} and code like 'E2E%'`;
      // Einkauf: Bestellungen vor ihren Lieferanten (kein Cascade)
      const suppliers = sql`select id from suppliers where tenant_id = ${t} and name like 'E2E %'`;
      await sql`delete from purchase_orders where supplier_id in (${suppliers})`;
      await sql`delete from suppliers where id in (${suppliers})`;
      // Nachbestellen (nachbestellen.spec.ts): von Haus aus aus; Regeln hängen am Artikel
      await sql`delete from reorder_settings where tenant_id = ${t}`;
      // Preisregeln aus automat-preise.spec.ts (der Demo-Shop hat sonst keine)
      await sql`delete from price_rules where tenant_id = ${t}`;
      // eBay-Nachbau (ebay.spec.ts): nur die Verbindung des Testkontos, Angebote hängen am Artikel
      await sql`delete from marketplace_connections where tenant_id = ${t} and account_id = 'e2e-ebay-user'`;
      // Amazon-Nachbau (amazon.spec.ts): ebenso nur das Testkonto
      await sql`delete from marketplace_connections where tenant_id = ${t} and account_id = 'A1E2ESELLER'`;
      // Weiterleitungen umgezogener Artikel (artikel-adresse.spec.ts)
      await sql`delete from redirects where tenant_id = ${t} and from_path like '/produkt/e2e-%'`;
      // OTTO-Nachbau (otto.spec.ts): ebenso nur das Testkonto
      await sql`delete from marketplace_connections where tenant_id = ${t} and account_id = 'E2E-PARTNER'`;
      // Artikel zuletzt: Varianten, Bestand und Bewegungen hängen per Cascade daran
      // Abo-Pläne aus abo-varianten.spec.ts
      await sql`delete from selling_plans where tenant_id = ${t} and name like 'E2E Varianten %'`;
      await sql`delete from products where tenant_id = ${t} and slug like 'e2e-%'`;
      const stores = sql`select id from warehouses where tenant_id = ${t} and name like 'E2E %'`;
      await sql`delete from stock_movements where warehouse_id in (${stores})`;
      await sql`delete from warehouses where id in (${stores})`;
      await sql`delete from invitations where tenant_id = ${t} and email like 'e2e-%@wawisys.test'`;
      await sql`delete from team_events where tenant_id = ${t} and target_email like 'e2e-%@wawisys.test'`;
      await sql`delete from memberships where tenant_id = ${t} and user_id in
        (select id from "user" where email like 'e2e-%@wawisys.test')`;
    }
    await sql`delete from operator_log where
      tenant_id in (select id from tenants where slug like 'e2e-%')
      or actor_id in (select id from "user" where email like 'e2e-%@wawisys.test')`;
    await sql`delete from tenants where slug like 'e2e-%'`;
    await sql`delete from "user" where email like 'e2e-%@wawisys.test'`;
  } finally {
    await sql.end();
  }
}

/** Mails der Tests aus Mailpit löschen (nur Empfänger e2e-…@wawisys.test, sonst nichts) */
async function cleanupMails(): Promise<void> {
  try {
    const response = await fetch(
      `${MAILPIT}/api/v1/search?query=${encodeURIComponent("to:e2e-")}&limit=1000`,
    );
    if (!response.ok) return;
    const { messages } = (await response.json()) as {
      messages: { ID: string; To: { Address: string }[] }[];
    };
    const ids = messages
      .filter((m) => m.To.some((t) => /^e2e-.*@wawisys\.test$/.test(t.Address)))
      .map((m) => m.ID);
    if (ids.length > 0)
      await fetch(`${MAILPIT}/api/v1/messages`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ IDs: ids }),
      });
  } catch {
    // Mailpit nicht erreichbar: dann gibt es auch nichts aufzuräumen
  }
}

/** Konto mit Passwort, bestätigt, mit eigener Firma */
async function createAccount(email: string, name: string, company: string, slug: string) {
  const db = createDb(APP_URL, { max: 1 });
  try {
    const userId = randomUUID();
    await db.$client`insert into "user" (id, name, email, email_verified)
      values (${userId}, ${name}, ${email}, true)`;
    await db.$client`insert into account (id, account_id, provider_id, user_id, password)
      values (${randomUUID()}, ${userId}, 'credential', ${userId}, ${await hashPassword(E2E_PASSWORD)})`;
    return await createTenant(db, { ownerUserId: userId, companyName: company, slug });
  } finally {
    await db.$client.end();
  }
}

/** Testartikel im Demo-Shop: 10 Stück im Hauptlager */
async function createProduct(
  product: E2eProduct,
  /** Chargen fürs Lager: Nummer, Stück, MHD in Tagen ab heute */
  batches: readonly { number: string; quantity: number; days: number }[] = [],
  /** Ein Bild (nur der Eintrag, ohne Datei) – der KI Automat nimmt nur Artikel mit Bild */
  image = false,
) {
  const owner = createDb(OWNER_URL, { max: 1 });
  const [demo] = await owner.$client<{ id: string }[]>`select id from tenants where slug = 'demo'`;
  await owner.$client.end();
  if (!demo) throw new Error("Demo-Shop fehlt – zuerst pnpm db:seed");
  const db = createDb(APP_URL, { max: 1 });
  try {
    await withTenant(db, demo.id, async (tx) => {
      const id = await saveProduct(tx, demo.id, {
        slug: product.slug,
        title: product.title,
        description: "Artikel der Browsertests – wird nach jedem Lauf gelöscht.",
        categoryId: null,
        active: true,
        options: product.sizes ? [{ name: "Größe", values: [...product.sizes] }] : [],
        variants: (product.sizes ?? [null]).map((size) => ({
          optionValues: (size ? { Größe: size } : {}) as Record<string, string>,
          sku: size ? `${product.sku}-${size}` : product.sku,
          ean: product.ean ?? null,
          priceGross: product.price,
          taxRate: 19,
        })),
      });
      const variant = (await getProduct(tx, id))?.variants[0];
      if (!variant) throw new Error("Variante fehlt");
      if (product.stock > 0)
        await bookStock(tx, demo.id, {
          variantId: variant.id,
          quantity: product.stock,
          reason: "receipt",
          note: "E2E Startbestand",
          warehouseId: await defaultWarehouseId(tx, demo.id),
        });
      if (image)
        await tx.insert(schema.productImages).values({
          tenantId: demo.id,
          productId: id,
          basePath: `e2e/${product.slug}`,
          widths: [320],
          width: 320,
          height: 320,
        });
      for (const batch of batches)
        await bookStock(tx, demo.id, {
          variantId: variant.id,
          quantity: batch.quantity,
          reason: "receipt",
          note: "E2E Charge",
          warehouseId: await defaultWarehouseId(tx, demo.id),
          batch: { number: batch.number, bestBefore: addDays(berlinToday(), batch.days) },
        });
    });
    await withOwner(async (sql) => {
      // Testartikel auch im Abo (Plan „Jeden Monat“ aus den Demo-Daten), der andere nur für Mitglieder
      if (product.plan)
        await sql`insert into selling_plan_assignments (tenant_id, selling_plan_id, product_id)
          select ${demo.id}, sp.id, p.id from selling_plans sp, products p
          where sp.tenant_id = ${demo.id} and sp.name = ${product.plan}
            and p.tenant_id = ${demo.id} and p.slug = ${product.slug}`;
      if (product.membersOnly)
        await sql`update products set members_only = true
          where tenant_id = ${demo.id} and slug = ${product.slug}`;
    });
  } finally {
    await db.$client.end();
  }
}

/**
 * Über das Anmeldeformular anmelden und die Cookies speichern. Eine noch gültige Anmeldung aus
 * einem früheren Lauf bleibt – das Formular erlaubt nur 10 Versuche je Adresse in 15 Minuten.
 */
async function login(email: string, password: string, file: string) {
  const browser = await chromium.launch();
  try {
    if (existsSync(file)) {
      const reused = await browser.newContext({ baseURL: ADMIN, storageState: file });
      const response = await reused.request.get("/mehr", { maxRedirects: 0 });
      await reused.close();
      if (response.status() === 200) return;
    }
    const page = await browser.newPage({ baseURL: ADMIN });
    await page.goto("/login");
    await page.getByLabel("E-Mail-Adresse").fill(email);
    await page.getByLabel("Passwort").fill(password);
    await page.getByRole("button", { name: "Anmelden" }).click();
    const failed = page.getByRole("alert").filter({ hasText: /\S/ });
    await Promise.race([
      page.waitForURL((url) => !url.pathname.startsWith("/login"), { timeout: 30_000 }),
      failed.waitFor({ timeout: 30_000 }).then(async () => {
        throw new Error(`Anmeldung ${email} fehlgeschlagen: ${await failed.innerText()}`);
      }),
    ]);
    await page.context().storageState({ path: file });
  } finally {
    await browser.close();
  }
}

/**
 * Neue Konten (Betreiber) über Better Auths Schnittstelle anmelden: Das Konto entsteht in jedem
 * Lauf neu, das Formular würde nach wenigen Läufen sperren. Das Formular prüft der Demo-Login.
 */
async function apiLogin(email: string, password: string, file: string) {
  const browser = await chromium.launch();
  try {
    const context = await browser.newContext({ baseURL: ADMIN });
    const response = await context.request.post("/api/auth/sign-in/email", {
      data: { email, password },
      headers: { origin: ADMIN },
    });
    if (!response.ok()) throw new Error(`Anmeldung ${email}: ${response.status()}`);
    await context.storageState({ path: file });
  } finally {
    await browser.close();
  }
}

/** Bewertungs-Einstellungen des Demo-Shops merken; der Teardown stellt sie wieder her */
async function rememberReviewSettings(): Promise<() => Promise<void>> {
  const before = await withOwner(
    (sql) => sql`select r.* from review_settings r join tenants t on t.id = r.tenant_id
      where t.slug = 'demo'`,
  );
  return () =>
    withOwner(async (sql) => {
      const [demo] = await sql<{ id: string }[]>`select id from tenants where slug = 'demo'`;
      if (!demo) return;
      await sql`delete from review_settings where tenant_id = ${demo.id}`;
      if (before[0]) await sql`insert into review_settings ${sql(before[0])}`;
    });
}

export default async function globalSetup() {
  const started = new Date();
  await cleanup();
  const restoreReviewSettings = await rememberReviewSettings();
  await createProduct(E2E_PRODUCT);
  await createProduct(E2E_MEMBER_PRODUCT);
  for (const part of [...E2E_SET_PARTS, E2E_SET, E2E_SET_SIZES]) await createProduct(part);
  for (const part of [...E2E_ASSEMBLY_PARTS, E2E_ASSEMBLY]) await createProduct(part);
  await createProduct(E2E_PURCHASE);
  await createProduct(E2E_REORDER.mobil);
  await createProduct(E2E_REORDER.desktop);
  await createProduct(E2E_BATCH_PRODUCT);
  await createProduct(E2E_EBAY_PRODUCT);
  await createProduct(E2E_EBAY_SHIRT);
  await createProduct(E2E_EBAY_OLD);
  await createProduct(E2E_AMAZON_PRODUCT);
  await createProduct(E2E_OTTO_PRODUCT, [], true);
  await createProduct(E2E_BLOCK_PRODUCT);
  await createProduct(E2E_TIER_PRODUCT);
  await createProduct(E2E_RESTOCK_PRODUCT);
  await createProduct(E2E_UNIT_PRICE_PRODUCT);
  await createProduct(E2E_OFFER_PRODUCT, E2E_OFFER_BATCHES);
  await createProduct(E2E_AUTOMAT_PRODUCT, E2E_AUTOMAT_BATCHES, true);
  await createProduct(E2E_PRICE_PRODUCT);
  await createProduct(E2E_SALE_PRODUCT, [], true);
  await createProduct(E2E_PROMOTION_PRODUCT);
  await createAccount(OPERATOR.email, OPERATOR.name, OPERATOR.company, OPERATOR.slug);
  await createAccount(TESTFIRMA.email, TESTFIRMA.name, TESTFIRMA.company, TESTFIRMA.slug);
  mkdirSync(AUTH_DIR, { recursive: true });
  await login("demo@wawisys.test", "demo-passwort-123", STATE.demo);
  await apiLogin(OPERATOR.email, E2E_PASSWORD, STATE.operator);
  await apiLogin(TESTFIRMA.email, E2E_PASSWORD, STATE.testfirma);
  return async () => {
    try {
      await restoreReviewSettings();
      // Sammelmail an den Händler, die erst die Bewertungen der Tests geplant haben
      await withOwner(
        (sql) => sql`delete from jobs where status = 'queued'
          and created_at >= ${started.toISOString()}
          and payload->>'template' = 'review_digest'
          and tenant_id = (select id from tenants where slug = 'demo')`,
      );
    } finally {
      await cleanup();
    }
  };
}
