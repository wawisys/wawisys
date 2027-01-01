import { randomUUID } from "node:crypto";
import { describe, expect, it, vi } from "vitest";

vi.mock("../db", () => ({ db: {} }));
vi.mock("../env", () => ({
  env: { SHOPS_BASE_URL: "https://wawisys.com", STORAGE_DIR: "/tmp/wawisys-test" },
}));

const { GROUP_TOOLS } = await import("./group-tools");
const { z } = await import("zod");

const id = randomUUID();

/* Sprint C18: Kundengruppen für Claude */
describe("Kundengruppen-Werkzeuge für Claude", () => {
  it("lesen mit customers:read, schreiben mit customers:write", () => {
    for (const t of Object.values(GROUP_TOOLS))
      expect(t.permission).toBe(t.readOnly ? "customers:read" : "customers:write");
    expect(Object.values(GROUP_TOOLS).filter((t) => t.readOnly)).toHaveLength(1);
  });

  it("Preise prüfen Betrag und Staffel", () => {
    const input = z.object(GROUP_TOOLS.wawisys_set_group_prices.input).strict();
    const ok = (price: object) => input.safeParse({ id, prices: [{ sku: "A", ...price }] }).success;
    expect(ok({ price_gross: 850, tiers: [{ min_quantity: 10, percent: 5 }] })).toBe(true);
    expect(ok({ price_gross: null, tiers: [] })).toBe(true);
    expect(ok({ price_gross: 8.5 })).toBe(false);
    expect(ok({ tiers: [{ min_quantity: 10 }] })).toBe(false);
  });

  it("Zuordnung nimmt Nummern und E-Mails, sonst nichts", () => {
    const input = z.object(GROUP_TOOLS.wawisys_assign_customer_group.input).strict();
    const parsed = input.parse({ group_id: null, customers: [10001, " A@Example.com "] });
    expect(parsed.customers).toEqual([10001, "a@example.com"]);
    expect(input.safeParse({ group_id: id, customers: ["Erika"] }).success).toBe(false);
    expect(input.safeParse({ group_id: id, customers: [] }).success).toBe(false);
    expect(input.safeParse({ group_id: "Händler", customers: [1] }).success).toBe(false);
  });
});
