import { describe, expect, it } from "vitest";
import { currentStep, pickStep, umzugSteps, type UmzugFacts } from "./umzug-steps";

const start: UmzugFacts = {
  provider: null,
  kind: null,
  connected: false,
  dryrunAt: null,
  importAt: null,
  designChoice: null,
  designImported: false,
  contentSkipped: false,
  contentImportAt: null,
  previewConfirmedAt: null,
  domainReady: false,
  live: false,
};

const day = (d: number) => new Date(Date.UTC(2026, 10, d));

const done = (f: UmzugFacts) =>
  umzugSteps(f)
    .filter((s) => s.done)
    .map((s) => s.key);

describe("umzugSteps", () => {
  it("beginnt mit der Wahl des Systems", () => {
    expect(currentStep(umzugSteps(start))).toBe("system");
    expect(done(start)).toEqual([]);
  });

  it("folgt dem Ablauf bis zum Import", () => {
    const f = { ...start, provider: "shopify", kind: "shop" as const, connected: true };
    expect(currentStep(umzugSteps(f))).toBe("dryrun");
    expect(currentStep(umzugSteps({ ...f, dryrunAt: day(1) }))).toBe("design");
    expect(currentStep(umzugSteps({ ...f, dryrunAt: day(1), designChoice: "template" }))).toBe(
      "import",
    );
  });

  it("eigenes Design zählt erst, wenn es übernommen ist", () => {
    const f = { ...start, designChoice: "own" as const };
    expect(done(f)).not.toContain("design");
    expect(done({ ...f, designImported: true })).toContain("design");
  });

  it("Shop: Import braucht Seiten und Blog, außer übersprungen", () => {
    const f = { ...start, kind: "shop" as const, importAt: day(2) };
    expect(done(f)).not.toContain("import");
    expect(umzugSteps(f).find((s) => s.key === "import")!.hint).toMatch(/Seiten und Blog fehlen/);
    expect(done({ ...f, contentImportAt: day(2) })).toContain("import");
    expect(done({ ...f, contentSkipped: true })).toContain("import");
  });

  it("Warenwirtschaft: ohne Seiten und Blog", () => {
    expect(done({ ...start, kind: "wawi", importAt: day(2) })).toContain("import");
  });

  it("Abgleich zählt nur nach der bestätigten Vorschau", () => {
    const f = {
      ...start,
      kind: "shop" as const,
      importAt: day(2),
      contentImportAt: day(2),
      previewConfirmedAt: day(3),
    };
    expect(done(f)).not.toContain("sync");
    expect(done({ ...f, importAt: day(4) })).not.toContain("sync");
    expect(done({ ...f, importAt: day(4), contentImportAt: day(4) })).toContain("sync");
    expect(done({ ...f, importAt: day(4), contentSkipped: true })).toContain("sync");
  });

  it("Domain fertig erst mit geöffnetem Shop", () => {
    expect(done({ ...start, domainReady: true })).not.toContain("domain");
    expect(done({ ...start, domainReady: true, live: true })).toContain("domain");
  });

  it("alles erledigt → letzter Schritt", () => {
    const steps = umzugSteps({
      provider: "shopify",
      kind: "shop",
      connected: true,
      dryrunAt: day(1),
      importAt: day(4),
      designChoice: "template",
      designImported: false,
      contentSkipped: false,
      contentImportAt: day(4),
      previewConfirmedAt: day(3),
      domainReady: true,
      live: true,
    });
    expect(steps.every((s) => s.done)).toBe(true);
    expect(currentStep(steps)).toBe("domain");
  });
});

describe("pickStep", () => {
  it("ohne Verbindung nicht über den aktuellen Schritt hinaus", () => {
    const steps = umzugSteps({ ...start, provider: "shopify" });
    expect(pickStep(steps, "import")).toBe("connect");
    expect(pickStep(steps, "system")).toBe("system");
    expect(pickStep(steps, "quatsch")).toBe("connect");
    expect(pickStep(steps, undefined)).toBe("connect");
  });

  it("verbunden: jeder Schritt wählbar", () => {
    const steps = umzugSteps({ ...start, provider: "shopify", connected: true });
    expect(pickStep(steps, "domain")).toBe("domain");
  });
});
