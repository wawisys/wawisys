import { describe, expect, it } from "vitest";
import { fixHref } from "./links";

describe("Links der SEO-Befunde", () => {
  it("führt bei fehlenden Fragen dorthin, wo man sie eintragen kann", () => {
    expect(fixHref("faqMissing", { kind: "product", id: "1" })?.href).toBe("/artikel/1#fragen");
    expect(fixHref("faqMissing", { kind: "category", id: "2" })?.href).toMatch(
      /^\/seo\/.+\/2#fragen$/,
    );
    expect(fixHref("titleMissing", { kind: "product", id: "1" })?.href).toMatch(/^\/seo\//);
    expect(fixHref("noindex", { kind: "product", id: "1" })).toBeNull();
  });
});
