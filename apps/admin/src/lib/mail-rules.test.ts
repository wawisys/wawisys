import { describe, expect, it } from "vitest";
import { isUndeliverable } from "./mail-rules";

describe("isUndeliverable", () => {
  it("reservierte Domains und Endungen", () => {
    for (const a of [
      "demo-abo-1@example.com",
      "x@shop.example.org",
      "Max <max@example.net>",
      "a@wawisys.test",
      "a@foo.invalid",
      "a@host.localhost",
    ])
      expect(isUndeliverable(a), a).toBe(true);
  });
  it("echte Adressen", () => {
    for (const a of [
      "erika.mustermann@gmail.com",
      "shop@demo.wawisys.com",
      "a@example.de",
      "a@myexample.com",
    ])
      expect(isUndeliverable(a), a).toBe(false);
  });
});
