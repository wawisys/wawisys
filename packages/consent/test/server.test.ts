// @vitest-environment node
import { createConsentLogHandler } from "../src/server/log-handler";
import { anonymizeIp } from "../src/server/privacy";
import { defaultConsentConfig } from "../src/schema";
import type { NewConsentLogRow } from "../src/server/types";

describe("anonymizeIp", () => {
  it("kürzt IPv4, IPv6 und gemappte Adressen", () => {
    expect(anonymizeIp("203.0.113.77")).toBe("203.0.113.0");
    expect(anonymizeIp("::ffff:203.0.113.77")).toBe("203.0.113.0");
    expect(anonymizeIp("2001:db8:85a3:8d3:1319:8a2e:370:7348")).toBe("2001:db8:85a3::");
    expect(anonymizeIp("2001:db8::1")).toBe("2001:db8:0::");
    expect(anonymizeIp("kaputt")).toBe("");
  });
});

describe("createConsentLogHandler", () => {
  const rows: Array<[string, NewConsentLogRow]> = [];
  const handler = createConsentLogHandler({
    resolveTenantId: (req) => (new URL(req.url).hostname === "shop-a.test" ? "tenant-a" : null),
    loadConfig: async () => defaultConsentConfig(),
    insertLog: async (t, row) => {
      rows.push([t, row]);
    },
    hashSecret: "geheim",
  });
  const req = (body: unknown, host = "shop-a.test", ip = "198.51.100.23") =>
    new Request(`https://${host}/api/consent`, {
      method: "POST",
      // Wie bei mittwald: X-Real-IP vom Ingress; X-Forwarded-For kann der Browser selbst schicken
      headers: {
        "content-type": "application/json",
        "x-real-ip": ip,
        "x-forwarded-for": "6.6.6.6",
        "user-agent": "UA",
      },
      body: JSON.stringify(body),
    });

  beforeEach(() => {
    rows.length = 0;
  });

  it("speichert gültige Einwilligung mit gekürzter IP, notwendige immer true", async () => {
    const res = await handler(
      req({
        id: "6ee98aad-eae2-4281-bfd1-0c695c921cdd",
        method: "custom",
        c: { marketing: true, necessary: false, fremd: true },
        path: "/produkt",
      }),
    );
    expect(res.status).toBe(201);
    expect(rows).toHaveLength(1);
    const [tenant, row] = rows[0]!;
    expect(tenant).toBe("tenant-a");
    expect(row.ipAnon).toBe("198.51.100.0");
    expect(row.categories).toEqual({
      necessary: true,
      statistics: false,
      preferences: false,
      marketing: true,
    });
    expect(row.uaHash).toHaveLength(64);
    expect(row.path).toBe("/produkt");
  });

  it("lehnt ungültige Daten und unbekannte Mandanten ab", async () => {
    expect((await handler(req({ id: "x", method: "custom", c: {} }))).status).toBe(400);
    expect(
      (await handler(req({ id: "6ee98aad-eae2-4281-bfd1-0c695c921cdd", method: "hack", c: {} })))
        .status,
    ).toBe(400);
    expect((await handler(req({}, "fremd.test"))).status).toBe(404);
    expect(rows).toHaveLength(0);
  });

  it("begrenzt Anfragen pro IP", async () => {
    const body = { id: "6ee98aad-eae2-4281-bfd1-0c695c921cdd", method: "accept", c: {} };
    const codes: number[] = [];
    for (let i = 0; i < 32; i++)
      codes.push((await handler(req(body, "shop-a.test", "192.0.2.9"))).status);
    expect(codes.filter((c) => c === 429).length).toBeGreaterThan(0);
  });
});
