import { randomUUID } from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb, withTenant } from "./client.js";
import { runMigrations } from "./migrations.js";
import {
  cancelNewsletterCampaign,
  confirmNewsletter,
  createNewsletterCampaign,
  deleteNewsletterCampaign,
  finishNewsletterCampaignIfDone,
  getNewsletterCampaign,
  markNewsletterDelivery,
  nextNewsletterDeliveries,
  NewsletterError,
  saveNewsletterCampaign,
  startNewsletterCampaign,
  deleteNewsletterSubscriber,
  deletePendingNewsletter,
  exportNewsletterSubscribers,
  listNewsletterSubscribers,
  newsletterByUnsubscribeToken,
  newsletterConfirmValid,
  newsletterCounts,
  newsletterMailContext,
  subscribeNewsletter,
  unsubscribeNewsletter,
} from "./queries/newsletter.js";
import { createTenant } from "./queries/tenants.js";
import { jobs, newsletterSubscribers, tenants, user } from "./schema/index.js";

/* Newsletter mit Double-Opt-in (W4) gegen wawisys_test, als App-Rolle. */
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
const inTenant = <T>(fn: Parameters<typeof withTenant<T>>[2], t = tenant) => withTenant(app, t, fn);
const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const CONSENT = "Ich möchte den Newsletter erhalten.";

const signup = (email: string, now = new Date(), t = tenant) =>
  inTenant(
    (tx) =>
      subscribeNewsletter(
        tx,
        t,
        { email, consentText: CONSENT, source: "/", ip: "203.0.113.5" },
        now,
      ),
    t,
  );

/** Token aus dem zuletzt eingestellten Mail-Job (so bekommt es sonst nur der Worker) */
async function lastToken(t = tenant): Promise<string> {
  const [job] = await owner
    .select({ payload: jobs.payload })
    .from(jobs)
    .where(and(eq(jobs.tenantId, t), sql`${jobs.payload}->>'template' = 'newsletter_confirm'`))
    .orderBy(sql`${jobs.createdAt} desc`)
    .limit(1);
  return (job!.payload as { token: string }).token;
}

const mailJobs = async () =>
  (
    await owner
      .select({ n: sql<number>`count(*)::int` })
      .from(jobs)
      .where(
        and(eq(jobs.tenantId, tenant), sql`${jobs.payload}->>'template' = 'newsletter_confirm'`),
      )
  )[0]!.n;

beforeAll(async () => {
  await runMigrations(owner);
  const userId = randomUUID();
  await app.insert(user).values({ id: userId, name: "nl", email: `nl-${run}@wawisys.test` });
  tenant = await createTenant(app, {
    ownerUserId: userId,
    companyName: "Brief GmbH",
    slug: `nl-${run}`,
  });
  other = await createTenant(app, {
    ownerUserId: userId,
    companyName: "Andere GmbH",
    slug: `nl2-${run}`,
  });
});

afterAll(async () => {
  await owner.delete(tenants).where(sql`${tenants.id} in (${tenant}, ${other})`);
  await owner.delete(user).where(sql`${user.email} like ${`%-${run}@wawisys.test`}`);
  await owner.$client.end();
  await app.$client.end();
});

describe("Newsletter-Anmeldung", () => {
  it("legt unbestätigt an, mit Nachweis und genau einer Bestätigungs-Mail", async () => {
    expect(await signup(` Erika-${run}@Example.com `)).toBe("sent");
    const [row] = await inTenant((tx) => listNewsletterSubscribers(tx, { q: `erika-${run}` }));
    expect(row).toMatchObject({
      email: `erika-${run}@example.com`,
      status: "pending",
      consentText: CONSENT,
      signupIp: "203.0.113.5",
    });
    expect(row!.confirmTokenHash).toMatch(/^[0-9a-f]{64}$/);
    expect(await mailJobs()).toBe(1);
    // Zweiter Versuch innerhalb von 24 Stunden: keine weitere Mail
    expect(await signup(`erika-${run}@example.com`)).toBe("skipped");
    expect(await mailJobs()).toBe(1);
  });

  it("bestätigt per Link genau einmal und meldet nach dem Abmelden ab", async () => {
    const token = await lastToken();
    expect(await inTenant((tx) => newsletterConfirmValid(tx, token))).toBe(true);
    expect(await inTenant((tx) => confirmNewsletter(tx, token, "198.51.100.7"))).toBe(
      `erika-${run}@example.com`,
    );
    expect(await inTenant((tx) => confirmNewsletter(tx, token, null))).toBeNull();
    const [row] = await inTenant((tx) => listNewsletterSubscribers(tx, { status: "subscribed" }));
    expect(row).toMatchObject({ confirmIp: "198.51.100.7", confirmTokenHash: null });
    // Angemeldet: keine neue Mail, auch nach mehr als 24 Stunden
    expect(await signup(`erika-${run}@example.com`, new Date(Date.now() + 2 * DAY))).toBe(
      "skipped",
    );
    expect(await inTenant((tx) => exportNewsletterSubscribers(tx))).toHaveLength(1);

    const unsub = row!.unsubscribeToken;
    expect(await inTenant((tx) => newsletterByUnsubscribeToken(tx, unsub))).toMatchObject({
      status: "subscribed",
    });
    expect(await inTenant((tx) => unsubscribeNewsletter(tx, unsub))).toBe(true);
    expect(await inTenant((tx) => unsubscribeNewsletter(tx, unsub))).toBe(true);
    expect(await inTenant((tx) => unsubscribeNewsletter(tx, "gibt-es-nicht"))).toBe(false);
    expect(await inTenant((tx) => newsletterCounts(tx))).toMatchObject({
      subscribed: 0,
      unsubscribed: 1,
    });
    expect(await inTenant((tx) => exportNewsletterSubscribers(tx))).toHaveLength(0);
  });

  it("erneute Anmeldung nach dem Abmelden braucht eine neue Bestätigung", async () => {
    expect(await signup(`erika-${run}@example.com`, new Date(Date.now() + 2 * DAY))).toBe("sent");
    const [row] = await inTenant((tx) => listNewsletterSubscribers(tx, { q: `erika-${run}` }));
    expect(row!.status).toBe("pending");
    expect(await inTenant((tx) => newsletterMailContext(tx, row!.id))).not.toBeNull();
  });

  it("abgelaufener Link bestätigt nicht", async () => {
    const now = new Date();
    await signup(`alt-${run}@example.com`, now);
    const token = await lastToken();
    const later = new Date(now.getTime() + 8 * DAY);
    expect(await inTenant((tx) => newsletterConfirmValid(tx, token, later))).toBe(false);
    expect(await inTenant((tx) => confirmNewsletter(tx, token, null, later))).toBeNull();
  });

  it("Firmen sehen nur ihre eigenen Abonnenten (RLS)", async () => {
    await signup(`fremd-${run}@example.com`, new Date(), other);
    const token = await lastToken(other);
    expect(
      await inTenant((tx) => listNewsletterSubscribers(tx, { q: `fremd-${run}` })),
    ).toHaveLength(0);
    expect(await inTenant((tx) => confirmNewsletter(tx, token, null))).toBeNull();
    expect(await inTenant((tx) => confirmNewsletter(tx, token, null), other)).toBe(
      `fremd-${run}@example.com`,
    );
  });

  it("Worker löscht unbestätigte Anmeldungen nach 30 Tagen, Verwaltung löscht einzeln", async () => {
    await signup(`vergessen-${run}@example.com`);
    await owner
      .update(newsletterSubscribers)
      .set({ createdAt: new Date(Date.now() - 31 * DAY) })
      .where(eq(newsletterSubscribers.email, `vergessen-${run}@example.com`));
    expect(await deletePendingNewsletter(app)).toBeGreaterThanOrEqual(1);
    expect(
      await inTenant((tx) => listNewsletterSubscribers(tx, { q: `vergessen-${run}` })),
    ).toHaveLength(0);

    const [row] = await inTenant((tx) => listNewsletterSubscribers(tx, { q: `erika-${run}` }));
    expect(await inTenant((tx) => deleteNewsletterSubscriber(tx, row!.id))).toBe(true);
    expect(
      await inTenant((tx) => listNewsletterSubscribers(tx, { q: `erika-${run}` })),
    ).toHaveLength(0);
  });
});

describe("Newsletter versenden (Schritt 2)", () => {
  const input = {
    subject: "Neu im Dezember",
    preheader: "Drei neue Boxen",
    body: "## Hallo\n\nWir haben **Neues**.",
    ctaLabel: "Ansehen",
    ctaHref: "/alle",
  };

  /** Angemeldete Adresse anlegen (Anmelden + Bestätigen) */
  async function subscribed(email: string) {
    await signup(email);
    const token = await lastToken();
    await inTenant((tx) => confirmNewsletter(tx, token, null));
  }

  it("Entwurf speichern, ohne Angemeldete nicht startbar, Pflichtfelder geprüft", async () => {
    const id = await inTenant((tx) => createNewsletterCampaign(tx, tenant, null));
    await expect(inTenant((tx) => startNewsletterCampaign(tx, tenant, id, null))).rejects.toThrow(
      "Betreff",
    );
    await inTenant((tx) => saveNewsletterCampaign(tx, id, input));
    await expect(inTenant((tx) => startNewsletterCampaign(tx, tenant, id, null))).rejects.toThrow(
      NewsletterError,
    );
    await inTenant((tx) => deleteNewsletterCampaign(tx, id));
    expect(await inTenant((tx) => getNewsletterCampaign(tx, id))).toBeNull();
  });

  it("hält Empfänger beim Start fest, überspringt später Abgemeldete, schließt ab", async () => {
    await subscribed(`a-${run}@example.com`);
    await subscribed(`b-${run}@example.com`);
    await signup(`offen-${run}@example.com`); // unbestätigt: bekommt nichts
    const id = await inTenant((tx) => createNewsletterCampaign(tx, tenant, null));
    await inTenant((tx) => saveNewsletterCampaign(tx, id, input));
    const n = await inTenant((tx) => startNewsletterCampaign(tx, tenant, id, null));
    expect(n).toBe(2);
    await expect(inTenant((tx) => saveNewsletterCampaign(tx, id, input))).rejects.toThrow(
      "nicht mehr ändern",
    );
    const [job] = await owner
      .select()
      .from(jobs)
      .where(and(eq(jobs.tenantId, tenant), eq(jobs.type, "newsletter_send")));
    expect(job!.payload).toEqual({ campaignId: id });

    // b meldet sich nach dem Start ab
    const [b] = await inTenant((tx) => listNewsletterSubscribers(tx, { q: `b-${run}` }));
    await inTenant((tx) => unsubscribeNewsletter(tx, b!.unsubscribeToken));

    const { deliveries } = await inTenant((tx) => nextNewsletterDeliveries(tx, id, 10));
    expect(deliveries).toHaveLength(2);
    const byMail = Object.fromEntries(deliveries.map((d) => [d.email, d]));
    expect(byMail[`a-${run}@example.com`]!.unsubscribeToken).toBeTruthy();
    expect(byMail[`b-${run}@example.com`]!.unsubscribeToken).toBeNull();

    await inTenant((tx) =>
      markNewsletterDelivery(tx, byMail[`b-${run}@example.com`]!, { skipped: "abgemeldet" }),
    );
    // a: zweimal Fehler, dann Erfolg
    let a = byMail[`a-${run}@example.com`]!;
    await inTenant((tx) => markNewsletterDelivery(tx, a, { ok: false, error: "ETIMEDOUT" }));
    a = (await inTenant((tx) => nextNewsletterDeliveries(tx, id, 10))).deliveries[0]!;
    expect(a.attempts).toBe(1);
    expect(await inTenant((tx) => finishNewsletterCampaignIfDone(tx, id))).toBe(1);
    await inTenant((tx) => markNewsletterDelivery(tx, a, { ok: true }));
    expect(await inTenant((tx) => finishNewsletterCampaignIfDone(tx, id))).toBe(0);
    const done = await inTenant((tx) => getNewsletterCampaign(tx, id));
    expect(done).toMatchObject({
      status: "sent",
      stats: { sent: 1, skipped: 1, queued: 0, failed: 0 },
    });
  });

  it("nach drei Fehlversuchen gilt ein Empfänger als fehlgeschlagen; Stoppen überspringt den Rest", async () => {
    const id = await inTenant((tx) => createNewsletterCampaign(tx, tenant, null));
    await inTenant((tx) => saveNewsletterCampaign(tx, id, input));
    await inTenant((tx) => startNewsletterCampaign(tx, tenant, id, null));
    for (let i = 0; i < 3; i++) {
      const [d] = (await inTenant((tx) => nextNewsletterDeliveries(tx, id, 1))).deliveries;
      await inTenant((tx) => markNewsletterDelivery(tx, d!, { ok: false, error: "550" }));
    }
    let c = await inTenant((tx) => getNewsletterCampaign(tx, id));
    expect(c!.stats.failed).toBe(1);
    await inTenant((tx) => cancelNewsletterCampaign(tx, id));
    c = await inTenant((tx) => getNewsletterCampaign(tx, id));
    expect(c).toMatchObject({ status: "cancelled", stats: { queued: 0 } });
    expect((await inTenant((tx) => nextNewsletterDeliveries(tx, id, 10))).deliveries).toEqual([]);
    await expect(inTenant((tx) => cancelNewsletterCampaign(tx, id))).rejects.toThrow(
      NewsletterError,
    );
  });

  it("fremde Firmen sehen die Aussendung nicht (RLS)", async () => {
    const id = await inTenant((tx) => createNewsletterCampaign(tx, tenant, null));
    expect(await inTenant((tx) => getNewsletterCampaign(tx, id), other)).toBeNull();
  });
});
