import { describe, expect, it } from "vitest";
import { generateApiKey, hashApiKey, isApiScope } from "./api-keys.js";
import { isValidProductSlug, isValidSlug, slugify } from "./slug.js";

describe("slugify", () => {
  it("macht aus Firmennamen gültige Slugs", () => {
    expect(slugify("Müller & Söhne GmbH")).toBe("mueller-soehne-gmbh");
    expect(slugify("  Café Été  ")).toBe("cafe-ete");
    expect(slugify("Straße 42")).toBe("strasse-42");
  });

  it("kürzt auf 40 Zeichen ohne Bindestrich am Ende", () => {
    const slug = slugify("a".repeat(39) + " b");
    expect(slug.length).toBeLessThanOrEqual(40);
    expect(slug.endsWith("-")).toBe(false);
  });

  it("kürzt Seitenadressen erst bei der angegebenen Länge", () => {
    const long = "brandnooz-xxl-kindheitstraum-adventskalender-2026";
    expect(slugify(long)).toBe("brandnooz-xxl-kindheitstraum-adventskale");
    expect(slugify(long, 80)).toBe(long);
  });
});

describe("isValidSlug", () => {
  it.each(["nordfaden", "mueller-soehne", "a1b"])("%s ist gültig", (slug) => {
    expect(isValidSlug(slug)).toBe(true);
  });
  it.each([
    "ab",
    "-shop",
    "shop-",
    "de--mo",
    "Demo",
    "app",
    "www",
    "demo",
    "hello",
    "mail",
    "a".repeat(41),
  ])("%s ist ungültig", (slug) => {
    expect(isValidSlug(slug)).toBe(false);
  });
});

describe("isValidProductSlug", () => {
  it("erlaubt bis zu 80 Zeichen, auch für Shops reservierte Namen", () => {
    expect(isValidProductSlug("messer-passend-fuer-gardena-sileno-city-250")).toBe(true);
    expect(isValidProductSlug("test")).toBe(true);
    expect(isValidProductSlug("a".repeat(80))).toBe(true);
  });
  it.each(["", "Messer", "messer-", "-messer", "a--b", "a/b", "möhre", "a".repeat(81)])(
    "„%s“ ist ungültig",
    (slug) => expect(isValidProductSlug(slug)).toBe(false),
  );
});

describe("API-Schlüssel", () => {
  it("erzeugt Schlüssel, deren Hash zum gespeicherten passt", () => {
    const { key, hash, prefix } = generateApiKey();
    expect(key.startsWith("wws_")).toBe(true);
    expect(key.startsWith(prefix)).toBe(true);
    expect(hashApiKey(key)).toBe(hash);
    expect(generateApiKey().key).not.toBe(key);
  });

  it("kennt nur definierte Scopes", () => {
    expect(isApiScope("products:read")).toBe(true);
    expect(isApiScope("toString")).toBe(false);
  });
});
