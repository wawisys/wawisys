import { describe, expect, it } from "vitest";
import { SLUG_PLACEHOLDER } from "./slug-placeholder";
import { shopUrl, shopUrlTemplate } from "./urls";

describe("shopUrl", () => {
  it("setzt den Slug als Subdomain vor die Basis", () => {
    expect(shopUrl("demo", "http://localhost:3101")).toBe("http://localhost:3101/s/demo");
    expect(shopUrl("nordfaden", "https://wawisys.com")).toBe("https://nordfaden.wawisys.com");
  });
});

describe("shopUrlTemplate", () => {
  it("behält den Platzhalter, damit das Formular ihn ersetzen kann", () => {
    expect(shopUrlTemplate("https://wawisys.com")).toBe(`${SLUG_PLACEHOLDER}.wawisys.com`);
    expect(shopUrlTemplate("http://localhost:3101")).toBe(`localhost:3101/s/${SLUG_PLACEHOLDER}`);
  });
});
