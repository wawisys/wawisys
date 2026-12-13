import { describe, expect, it } from "vitest";
import { contentPreviewValid, sealContentPreview } from "./content-preview.js";
import { derivedKeyring, type SecretKeys } from "./secret-box.js";

const keys: SecretKeys = { keyring: derivedKeyring("x".repeat(40)), legacy: [] };
const other: SecretKeys = { keyring: derivedKeyring("y".repeat(40)), legacy: [] };

describe("content preview", () => {
  const now = new Date("2026-12-13T12:00:00Z");
  const token = sealContentPreview("shop-a", keys, now);

  it("gilt für den Shop, für den er erzeugt wurde", () => {
    expect(contentPreviewValid(token, "shop-a", keys, now)).toBe(true);
  });

  it("nicht für einen anderen Shop, andere Schlüssel oder nach Ablauf", () => {
    expect(contentPreviewValid(token, "shop-b", keys, now)).toBe(false);
    expect(contentPreviewValid(token, "shop-a", other, now)).toBe(false);
    const later = new Date(now.getTime() + 121 * 60_000);
    expect(contentPreviewValid(token, "shop-a", keys, later)).toBe(false);
  });

  it("Unsinn ist ungültig", () => {
    expect(contentPreviewValid("", "shop-a", keys, now)).toBe(false);
    expect(contentPreviewValid("v1:k1:abc", "shop-a", keys, now)).toBe(false);
  });
});
