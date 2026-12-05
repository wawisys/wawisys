import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb, withTenant } from "./client.js";
import { runMigrations } from "./migrations.js";
import {
  acceptInvitation,
  changeRole,
  createInvitation,
  invitationByToken,
  listInvitations,
  listMembers,
  listTeamEvents,
  removeMember,
  revokeInvitation,
} from "./queries/team.js";
import { createTenant } from "./queries/tenants.js";
import { invitations, teamEvents, tenants, user } from "./schema/index.js";

/* Team und Rollen gegen wawisys_test, als App-Rolle. */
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
const mail = (name: string) => `${name}-${run}@wawisys.test`;
let tenant = "";
let other = "";
let ownerId = "";
let shipperId = "";

async function newUser(name: string) {
  const id = randomUUID();
  await app.insert(user).values({ id, name, email: mail(name) });
  return id;
}

function invite(email: string, tokenHash: string, expiresAt = new Date(Date.now() + 86_400_000)) {
  return withTenant(app, tenant, (tx) =>
    createInvitation(tx, tenant, {
      email,
      role: "shipping",
      invitedBy: ownerId,
      tokenHash,
      expiresAt,
    }),
  );
}

beforeAll(async () => {
  await runMigrations(owner);
  ownerId = await newUser("inhaber");
  tenant = await createTenant(app, {
    ownerUserId: ownerId,
    companyName: "Team A",
    slug: `team-a-${run}`,
  });
  other = await createTenant(app, {
    ownerUserId: await newUser("fremd"),
    companyName: "Team B",
    slug: `team-b-${run}`,
  });
  shipperId = await newUser("versand");
  // Hier geht es um Rollen, nicht um die Grenzen der Tarife (limits.db.test.ts)
  await owner
    .update(tenants)
    .set({ plan: "internal" })
    .where(sql`${tenants.id} in (${tenant}, ${other})`);
});

afterAll(async () => {
  await owner.delete(tenants).where(sql`${tenants.id} in (${tenant}, ${other})`);
  await owner.delete(user).where(sql`${user.email} like ${`%-${run}@wawisys.test`}`);
  await owner.$client.end();
  await app.$client.end();
});

describe("Team und Rollen", () => {
  it("Einladung annehmen macht zum Mitglied mit der Rolle, nur einmal und nur mit passender Adresse", async () => {
    await invite(mail("Versand").toUpperCase(), `t1-${run}`);
    expect(await invitationByToken(app, `t1-${run}`)).toMatchObject({
      tenantId: tenant,
      tenantName: "Team A",
      email: mail("versand"),
      role: "shipping",
    });
    const stranger = await newUser("falsch");
    expect((await acceptInvitation(app, `t1-${run}`, stranger)).status).toBe("email");
    expect(await acceptInvitation(app, `t1-${run}`, shipperId)).toEqual({
      status: "ok",
      tenantId: tenant,
    });
    expect((await acceptInvitation(app, `t1-${run}`, shipperId)).status).toBe("used");
    expect((await acceptInvitation(app, `nix-${run}`, shipperId)).status).toBe("missing");
    const members = await withTenant(app, tenant, (tx) => listMembers(tx));
    expect(members.map((m) => [m.email, m.role])).toEqual([
      [mail("inhaber"), "owner"],
      [mail("versand"), "shipping"],
    ]);
    await expect(invite(mail("versand"), `t2-${run}`)).rejects.toThrow("schon zum Team");
  });

  it("abgelaufene und zurückgezogene Einladungen gelten nicht; neue Einladung ersetzt die alte", async () => {
    await invite(mail("alt"), `alt-${run}`, new Date(Date.now() - 1000));
    expect((await acceptInvitation(app, `alt-${run}`, await newUser("alt"))).status).toBe(
      "expired",
    );
    const first = await invite(mail("neu"), `n1-${run}`);
    await invite(mail("neu"), `n2-${run}`);
    expect((await invitationByToken(app, `n1-${run}`))?.revokedAt).not.toBeNull();
    const open = await withTenant(app, tenant, (tx) => listInvitations(tx));
    expect(open.map((i) => i.tokenHash)).toContain(`n2-${run}`);
    expect(open.map((i) => i.id)).not.toContain(first.id);
    const second = open.find((i) => i.tokenHash === `n2-${run}`)!;
    expect(
      await withTenant(app, tenant, (tx) => revokeInvitation(tx, tenant, second.id, ownerId)),
    ).toBe(true);
    expect((await acceptInvitation(app, `n2-${run}`, await newUser("neu"))).status).toBe("revoked");
  });

  it("andere Firmen sehen weder Mitglieder noch Einladungen noch Verlauf", async () => {
    await withTenant(app, other, async (tx) => {
      expect((await listMembers(tx)).map((m) => m.email)).toEqual([mail("fremd")]);
      expect(await listInvitations(tx)).toEqual([]);
      expect(await listTeamEvents(tx)).toEqual([]);
    });
  });

  it("der letzte Inhaber bleibt; Rolle ändern und Entfernen landen im Verlauf", async () => {
    await expect(
      withTenant(app, tenant, (tx) =>
        changeRole(tx, tenant, { userId: ownerId, role: "admin", actorId: ownerId }),
      ),
    ).rejects.toThrow("letzte Inhaber");
    await expect(
      withTenant(app, tenant, (tx) =>
        removeMember(tx, tenant, { userId: ownerId, actorId: ownerId }),
      ),
    ).rejects.toThrow("letzte Inhaber");
    await withTenant(app, tenant, (tx) =>
      changeRole(tx, tenant, { userId: shipperId, role: "owner", actorId: ownerId }),
    );
    await withTenant(app, tenant, (tx) =>
      changeRole(tx, tenant, { userId: ownerId, role: "admin", actorId: shipperId }),
    );
    await withTenant(app, tenant, (tx) =>
      removeMember(tx, tenant, { userId: ownerId, actorId: shipperId }),
    );
    const members = await withTenant(app, tenant, (tx) => listMembers(tx));
    expect(members.map((m) => m.email)).toEqual([mail("versand")]);
    const events = await withTenant(app, tenant, (tx) => listTeamEvents(tx));
    expect(events.map((e) => e.action)).toEqual(
      expect.arrayContaining([
        "invited",
        "joined",
        "invitation_revoked",
        "role_changed",
        "removed",
      ]),
    );
  });

  it("der Verlauf lässt sich nicht nachträglich ändern", async () => {
    await expect(
      withTenant(app, tenant, (tx) => tx.delete(teamEvents).where(eq(teamEvents.tenantId, tenant))),
    ).rejects.toThrow();
    await expect(
      withTenant(app, tenant, (tx) =>
        tx.update(invitations).set({ role: "owner" }).where(eq(invitations.tenantId, other)),
      ),
    ).resolves.toBeDefined();
  });
});
