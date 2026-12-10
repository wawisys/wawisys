import { describe, expect, it, vi } from "vitest";

vi.mock("../db", () => ({ db: {} }));
vi.mock("../env", () => ({
  env: { SHOPS_BASE_URL: "https://wawisys.com", STORAGE_DIR: "/tmp/wawisys-test" },
}));

const { DESIGN_TOOLS } = await import("./design-tools");
const { DESIGN_GUIDE } = await import("./design-guide");
const { z } = await import("zod");

/* Phase G: Claude gestaltet nur den Entwurf (ENTSCHEIDUNGEN.md Punkt 37) */
describe("Design-Werkzeuge für Claude", () => {
  it("brauchen alle das Recht shop:design", () => {
    for (const tool of Object.values(DESIGN_TOOLS)) expect(tool.permission).toBe("shop:design");
  });

  it("es gibt kein Werkzeug zum Veröffentlichen", () => {
    const names = Object.keys(DESIGN_TOOLS).join(" ");
    expect(names).not.toMatch(/publish|veroeffentlich|live/i);
  });

  it("der Entwurf nimmt nur Felder aus der Auswahl an", () => {
    const input = z.object(DESIGN_TOOLS.wawisys_design_draft.input).strict();
    // eslint-disable-next-line no-restricted-syntax -- Eingabe aus Claudes Sicht, keine Gestaltung
    expect(input.safeParse({ brandColor: "#7A1F3D", homeLayout: "ruhig" }).success).toBe(true);
    expect(input.safeParse({ homeLayout: "eigenes" }).success).toBe(false);
    expect(input.safeParse({ brandColor: "red" }).success).toBe(false);
    expect(input.safeParse({ css: "body{display:none}" }).success).toBe(false);
    expect(input.safeParse({ heroImage: null }).success).toBe(true);
  });

  it("der Leitfaden nennt die Werkzeuge und dass nur die Person veröffentlicht", () => {
    for (const name of Object.keys(DESIGN_TOOLS)) expect(DESIGN_GUIDE).toContain(name);
    expect(DESIGN_GUIDE).toMatch(/veröffentlicht/);
  });

  it("Seiten: target oder neue Landingpage, Abschnittsliste begrenzt", () => {
    const input = z.object(DESIGN_TOOLS.wawisys_page_draft.input).strict();
    expect(input.safeParse({ target: "home", sections: [] }).success).toBe(true);
    expect(
      input.safeParse({ new_landing_page: { title: "Advent" }, sections: [{ type: "hero" }] })
        .success,
    ).toBe(true);
    expect(input.safeParse({ target: "kasse", sections: [] }).success).toBe(false);
    expect(
      input.safeParse({ target: "home", sections: Array(41).fill({ type: "text" }) }).success,
    ).toBe(false);
    expect(input.safeParse({ target: "home", sections: [{ html: "<b>" }] }).success).toBe(false);
  });
});
