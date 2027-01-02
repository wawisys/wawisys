import { describe, expect, it } from "vitest";
import {
  fillReorderTemplate,
  REORDER_BODY,
  REORDER_SUBJECT,
  reorderTemplateProblem,
  type ReorderMailData,
} from "./reorder-mail.js";

const data: ReorderMailData = {
  number: "EK-1005",
  company: "Demo GmbH",
  supplier: "Rösterei Nord",
  contactName: "Frau Bohne",
  customerNumber: "K-77",
  expected: "12.01.2027",
  lines: [
    { quantity: 20, title: "Kaffee", sku: "KAF-1", supplierSku: "RN-500" },
    { quantity: 6, title: "Tee", sku: "TEE-1", supplierSku: "" },
  ],
};

describe("Nachbestellen: Mailvorlage (M21)", () => {
  it("Standardtext mit allen Angaben", () => {
    const mail = fillReorderTemplate({ subject: "", body: "" }, data);
    expect(mail.subject).toBe("Bestellung EK-1005 – Demo GmbH");
    expect(mail.body).toContain("Guten Tag Frau Bohne,");
    expect(mail.body).toContain(
      "20 × RN-500 Kaffee (unsere Art.-Nr. KAF-1)\n6 × Tee (unsere Art.-Nr. TEE-1)",
    );
    expect(mail.body).toContain("Unsere Kundennummer: K-77");
  });

  it("leere Angaben: Zeile fällt weg, keine Lücken", () => {
    const { body } = fillReorderTemplate(
      { subject: "", body: "" },
      { ...data, contactName: "", customerNumber: "", expected: "" },
    );
    expect(body).toMatch(/^Guten Tag,\n/);
    expect(body).not.toMatch(/Kundennummer|Liefertermin:|\n{3}|\{\{/);
  });

  it("Werte werden nicht selbst als Vorlage gelesen, der Betreff bleibt einzeilig", () => {
    const mail = fillReorderTemplate(
      { subject: "{{lieferant}}", body: "{{positionen}}" },
      {
        ...data,
        supplier: "A\r\nBcc: x@example.com",
        lines: [{ quantity: 1, title: "{{firma}} $&", sku: "S", supplierSku: "" }],
      },
    );
    expect(mail.subject).toBe("A Bcc: x@example.com");
    expect(mail.body).toBe("1 × {{firma}} $& (unsere Art.-Nr. S)");
  });

  it("prüft Vorlagen", () => {
    expect(reorderTemplateProblem("", "")).toBeNull();
    expect(reorderTemplateProblem(REORDER_SUBJECT, REORDER_BODY)).toBeNull();
    expect(reorderTemplateProblem("", "Bitte liefern")).toMatch(/fehlt \{\{positionen\}\}/);
    expect(reorderTemplateProblem("", "{{positionen}} {{preis}}")).toMatch(/\{\{preis\}\}/);
    expect(reorderTemplateProblem("a\nb", "")).toMatch(/eine Zeile/);
    expect(reorderTemplateProblem("{{positionen}}", "")).toMatch(/Betreff/);
    expect(reorderTemplateProblem("x".repeat(151), "")).toMatch(/150/);
  });
});
