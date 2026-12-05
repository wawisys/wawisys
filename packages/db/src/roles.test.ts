import { describe, expect, it } from "vitest";
import { can, permissionsOf, permissionsOfScopes, ROLES } from "./roles.js";

describe("Rollen", () => {
  it("Inhaber darf alles, Verwaltung fast alles", () => {
    expect(can("owner", "team:write")).toBe(true);
    expect(can("admin", "team:write")).toBe(false);
    expect(can("admin", "payments:write")).toBe(false);
    expect(can("admin", "shop:publish")).toBe(false);
    expect(can("admin", "orders:cancel")).toBe(true);
  });

  it("Aufgaben-Rollen sind eng", () => {
    expect(permissionsOf("shipping")).toEqual(["orders:read", "orders:ship", "subscriptions:read"]);
    expect(can("admin", "subscriptions:write")).toBe(true);
    expect(can("support", "subscriptions:write")).toBe(false);
    expect(can("shipping", "orders:cancel")).toBe(false);
    expect(can("warehouse", "orders:read")).toBe(false);
    expect(can("accounting", "orders:pay")).toBe(true);
    expect(can("accounting", "orders:ship")).toBe(false);
    expect(can("support", "customers:export")).toBe(false);
    expect(Object.keys(ROLES)).toHaveLength(6);
  });

  it("API-Scopes werden zu Berechtigungen", () => {
    expect(permissionsOfScopes(["orders:write"]).sort()).toEqual(["orders:pay", "orders:ship"]);
    expect(permissionsOfScopes(["products:read"])).toEqual(["products:read"]);
    expect(permissionsOfScopes(["orders:read"]).sort()).toEqual(["orders:read", "reports:read"]);
    const all = permissionsOfScopes([
      "products:read",
      "products:write",
      "stock:read",
      "stock:write",
      "orders:read",
      "orders:write",
      "customers:read",
      "customers:write",
    ]);
    expect(all).toContain("import:run");
    expect(all).not.toContain("orders:cancel");
  });
});
