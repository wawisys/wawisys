import { randomUUID } from "node:crypto";
import { hashPassword as betterAuthScrypt } from "better-auth/crypto";
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb } from "./client.js";
import { runMigrations } from "./migrations.js";
import { upgradePasswordHash, verifyPassword } from "./passwords.js";
import { account, user } from "./schema/index.js";

/* Alte scrypt-Hashes werden nach der Anmeldung durch Argon2id ersetzt. */
const owner = createDb(
  process.env.TEST_MIGRATION_DATABASE_URL ??
    "postgres://wawisys_owner:wawisys_owner@localhost:5462/wawisys_test",
  { max: 1 },
);
const app = createDb(
  process.env.TEST_DATABASE_URL ?? "postgres://wawisys_app:wawisys_app@localhost:5462/wawisys_test",
  { max: 1 },
);
const run = randomUUID().slice(0, 8);
const userId = randomUUID();

beforeAll(async () => {
  await runMigrations(owner);
  await app.insert(user).values({ id: userId, name: "pw", email: `pw-${run}@wawisys.test` });
  await app.insert(account).values({
    id: randomUUID(),
    accountId: userId,
    providerId: "credential",
    userId,
    password: await betterAuthScrypt("altes-passwort-123"),
  });
});

afterAll(async () => {
  await owner.delete(user).where(sql`${user.email} = ${`pw-${run}@wawisys.test`}`);
  await owner.$client.end();
  await app.$client.end();
});

const stored = async () =>
  (await app.select().from(account).where(eq(account.userId, userId)))[0]!.password!;

describe("Passwort-Hash umstellen", () => {
  it("schreibt nichts bei falschem Passwort", async () => {
    const before = await stored();
    expect(await upgradePasswordHash(app, userId, "falsch-falsch")).toBe(false);
    expect(await stored()).toBe(before);
  });

  it("ersetzt scrypt durch Argon2id, einmal", async () => {
    expect(await upgradePasswordHash(app, userId, "altes-passwort-123")).toBe(true);
    const hash = await stored();
    expect(hash.startsWith("$argon2id$")).toBe(true);
    expect(await verifyPassword({ hash, password: "altes-passwort-123" })).toBe(true);
    expect(await upgradePasswordHash(app, userId, "altes-passwort-123")).toBe(false);
    expect(await stored()).toBe(hash);
  });
});
