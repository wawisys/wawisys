import { describe, expect, it } from "vitest";
import { clientSecretStorage, open, seal } from "./secret-box";

const TENANT = "11111111-1111-4111-8111-111111111111";

describe("secret-box (Admin)", () => {
  it("bindet den Wert an Spalte und Firma, Schlüssel lokal aus AUTH_SECRET abgeleitet", () => {
    const sealed = seal("whsec_geheim", "webhook_endpoints.secret_encrypted", TENANT);
    expect(sealed.startsWith("v1:dev:")).toBe(true);
    expect(open(sealed, "webhook_endpoints.secret_encrypted", TENANT)).toBe("whsec_geheim");
    expect(() => open(sealed, "webhook_endpoints.secret_encrypted", "andere")).toThrow();
    expect(() => open(sealed, "import_sources.secret_encrypted", TENANT)).toThrow();
  });

  it("verschlüsselt OAuth-Client-Secrets für Better Auth", async () => {
    const stored = await clientSecretStorage.encrypt("geheim");
    expect(stored.startsWith("v1:")).toBe(true);
    expect(await clientSecretStorage.decrypt(stored)).toBe("geheim");
  });
});
