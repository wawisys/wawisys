import { randomUUID } from "node:crypto";
import { describe, expect, it, vi } from "vitest";

vi.mock("../db", () => ({ db: {} }));
vi.mock("../env", () => ({
  env: { SHOPS_BASE_URL: "https://wawisys.com", STORAGE_DIR: "/tmp/wawisys-test" },
}));

const { SEO_TOOLS } = await import("./seo-tools");
const { z } = await import("zod");

const ID = randomUUID();

/* Phase Q: Claude pflegt SEO und häufige Fragen mit dem Recht shop:design */
describe("SEO-Werkzeuge für Claude", () => {
  it("brauchen das Recht shop:design; nur update schreibt", () => {
    for (const t of Object.values(SEO_TOOLS)) expect(t.permission).toBe("shop:design");
    expect(SEO_TOOLS.wawisys_seo_read.readOnly).toBe(true);
    expect(SEO_TOOLS.wawisys_seo_update.readOnly).toBe(false);
  });

  it("update prüft Art, Längen und Fragen", () => {
    const input = z.object(SEO_TOOLS.wawisys_seo_update.input).strict();
    const faq = [{ q: "Passt der Akku in ältere Modelle?", a: "Ja, ab Baujahr 2019." }];
    expect(input.safeParse({ kind: "product", id: ID, faq }).success).toBe(true);
    expect(input.safeParse({ kind: "product", id: ID, faq: [] }).success).toBe(true);
    expect(input.safeParse({ kind: "marke", id: ID }).success).toBe(false);
    expect(input.safeParse({ kind: "page", id: ID, seo_title: "x".repeat(500) }).success).toBe(
      false,
    );
    expect(input.safeParse({ kind: "page", id: ID, faq: [{ q: "Frage?", a: "" }] }).success).toBe(
      false,
    );
    expect(input.safeParse({ kind: "page", id: ID, faq: Array(11).fill(faq[0]) }).success).toBe(
      false,
    );
  });
});
