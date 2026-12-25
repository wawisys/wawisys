import { randomUUID } from "node:crypto";
import { rm, rmdir } from "node:fs/promises";
import path from "node:path";
import { expect, test } from "@playwright/test";
import { tariffInvoiceData } from "@wawisys/db";
import { withOwner } from "./db";
import { MAILPIT } from "./constants";
import { blockForeignHosts, pdfText, waitForMail } from "./helpers";

/*
 * Abnahme Sprint T3 „Rechnungen an Händler“, Teil Admin: Unter Einstellungen → Abo-Tarif stehen
 * die Rechnungen von wawisys, die PDF öffnet sich mit Leistungszeitraum und Abo-Nummer. Die
 * Rechnung selbst entsteht im Abgleich mit PayPal (DB-Test billing-invoices.db.test.ts); hier
 * wird sie für den Demo-Inhaber vorbereitet – Jahr 1999, damit keine echte Nummer belegt wird.
 */

const run = randomUUID().slice(0, 8);
const paypalId = `I-E2E-${run}`;
const number = 10_000 + Math.floor(Math.random() * 89_999);
const displayNumber = `WS-1999-${number}`;

test.beforeEach(async ({ context }) => {
  await blockForeignHosts(context);
});

test.beforeAll(async () => {
  const data = tariffInvoiceData({
    seller: {
      name: "Studio Luy UG (haftungsbeschränkt)",
      street: "Norderreihe 21",
      postalCode: "22767",
      city: "Hamburg",
      country: "DE",
      email: "hello@wawisys.com",
      phone: null,
      vatId: "DE459298622",
      taxNumber: null,
      bankAccountHolder: null,
      iban: null,
      bic: null,
      register: ["Amtsgericht Hamburg, HRB 195975"],
    },
    buyer: {
      name: "Demo GmbH",
      street: "Werkstraße 5",
      postalCode: "20095",
      city: "Hamburg",
      country: "DE",
    },
    plan: "shop",
    billing: "monthly",
    grossCents: 1535,
    paidAt: new Date("1999-12-01T09:00:00Z"),
    period: { periodStart: "1999-12-01", periodEnd: "1999-12-31" },
    reference: paypalId,
  });
  await withOwner(async (sql) => {
    const [shop] = await sql<
      { tenant_id: string }[]
    >`select tenant_id from shops where slug = 'demo'`;
    const tenant = shop!.tenant_id;
    // Abgelaufenes Abo: an der kostenlosen Demo-Firma ändert es nichts
    const [sub] = await sql<{ id: string }[]>`
      insert into subscriptions (tenant_id, plan, billing, net_cents, status, paypal_id)
      values (${tenant}, 'shop', 'monthly', 1290, 'expired', ${paypalId}) returning id`;
    await sql`
      insert into billing_invoices (tenant_id, subscription_id, kind, year, number, display_number,
        source_key, paypal_transaction_id, issued_at, net_cents, tax_cents, gross_cents, data,
        file_path, mailed_at)
      values (${tenant}, ${sub!.id}, 'invoice', 1999, ${number}, ${displayNumber},
        ${`payment:E2E-${run}`}, ${`E2E-${run}`}, '1999-12-01T09:00:00Z', 1290, 245, 1535,
        ${JSON.stringify(data)}::jsonb, ${`billing-invoices/e2e/${displayNumber}.pdf`}, now())`;
  });
});

test.afterAll(async () => {
  // Rechnungen hängen am Abo (on delete cascade)
  await withOwner((sql) => sql`delete from subscriptions where paypal_id = ${paypalId}`);
  // Die beim Abruf abgelegte PDF (wie in der App: STORAGE_DIR relativ zu apps/admin)
  const storage = path.resolve(process.env.STORAGE_DIR ?? "../../storage");
  await rm(path.join(storage, "billing-invoices", "e2e"), { recursive: true, force: true });
  await rmdir(path.join(storage, "billing-invoices")).catch(() => undefined);
});

test("Rechnungen von wawisys unter Abo-Tarif, PDF mit Leistungszeitraum", async ({ page }) => {
  await page.goto("/einstellungen/tarif");
  await expect(page.getByRole("heading", { name: "Rechnungen" })).toBeVisible();
  const item = page.getByRole("listitem").filter({ hasText: `Rechnung ${displayNumber}` });
  await expect(item).toContainText("15,35 €");
  await expect(item).toContainText("01.12.1999 – 31.12.1999");
  if (process.env.SHOT_DIR) {
    await item.scrollIntoViewIfNeeded();
    await page.screenshot({
      path: `${process.env.SHOT_DIR}/tarif-${test.info().project.name}.png`,
    });
  }
  const link = item.getByRole("link", { name: "PDF öffnen" });
  const box = await link.boundingBox();
  expect(box!.height).toBeGreaterThanOrEqual(44);

  const response = await page.request.get((await link.getAttribute("href"))!);
  expect(response.status()).toBe(200);
  expect(response.headers()["content-type"]).toBe("application/pdf");
  const text = await pdfText(new Uint8Array(await response.body()));
  expect(text).toContain(displayNumber);
  expect(text).toContain("Leistung vom");
  expect(text).toContain(paypalId);
  expect(text).toContain("wawisys Tarif Shop, monatlich");

  // Fremde Kennung: nichts
  const missing = await page.request.get(`/einstellungen/tarif/rechnungen/${randomUUID()}`);
  expect(missing.status()).toBe(404);
});

test("Rechnung kommt per Mail mit PDF an den Inhaber", async ({}, info) => {
  test.skip(info.project.name !== "desktop", "Mail einmal genügt");
  const mailNumber = number + 1;
  const mailDisplay = `WS-1999-${mailNumber}`;
  const ownerEmail = await withOwner(async (sql) => {
    const [row] = await sql<{ id: string; tenant_id: string; email: string }[]>`
      select b.id, b.tenant_id, u.email from billing_invoices b
      join memberships m on m.tenant_id = b.tenant_id and m.role = 'owner'
      join "user" u on u.id = m.user_id
      where b.display_number = ${displayNumber} limit 1`;
    // Zweiter Beleg ohne Versandvermerk, Job wie von recordTariffPayment eingereiht
    const [copy] = await sql<{ id: string }[]>`
      insert into billing_invoices (tenant_id, subscription_id, kind, year, number, display_number,
        source_key, paypal_transaction_id, issued_at, net_cents, tax_cents, gross_cents, data, file_path)
      select tenant_id, subscription_id, kind, year, ${mailNumber}, ${mailDisplay},
        ${`payment:E2E-MAIL-${run}`}, paypal_transaction_id, issued_at, net_cents, tax_cents,
        gross_cents, data, ${`billing-invoices/e2e/${mailDisplay}.pdf`}
      from billing_invoices where id = ${row!.id} returning id`;
    await sql`insert into jobs (tenant_id, type, status, payload)
      values (${row!.tenant_id}, 'billing_invoice', 'queued', ${JSON.stringify({ invoiceId: copy!.id })}::jsonb)`;
    return row!.email;
  });
  const mail = await waitForMail(
    ownerEmail,
    new RegExp(`Deine Rechnung ${mailDisplay} von wawisys`),
  );
  expect(mail.text).toMatch(/15,35\s€/);
  expect(mail.text).toContain("ZUGFeRD");
  const search = (await (
    await fetch(
      `${MAILPIT}/api/v1/search?query=${encodeURIComponent(`subject:"${mailDisplay}"`)}&limit=1`,
    )
  ).json()) as { messages: { ID: string }[] };
  const message = (await (
    await fetch(`${MAILPIT}/api/v1/message/${search.messages[0]!.ID}`)
  ).json()) as { Attachments: { FileName: string; ContentType: string }[] };
  expect(message.Attachments).toEqual([
    expect.objectContaining({
      FileName: `Rechnung-${mailDisplay}.pdf`,
      ContentType: "application/pdf",
    }),
  ]);
  // Versandvermerk gesetzt: ein zweiter Job verschickt nichts mehr
  await expect
    .poll(() =>
      withOwner(
        (sql) => sql`select mailed_at from billing_invoices where display_number = ${mailDisplay}`,
      ).then((rows) => rows[0]?.mailed_at ?? null),
    )
    .not.toBeNull();
});
