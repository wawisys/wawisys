import { describe, expect, it } from "vitest";
import { newSection, resolveTemplate, TEMPLATE_LIMITS } from "@wawisys/db/sections";
import {
  addBlock,
  addSection,
  duplicateBlock,
  duplicateSection,
  HISTORY_LIMIT,
  moveBlock,
  moveSection,
  record,
  redo,
  removeSection,
  setBlockSetting,
  setSectionSetting,
  toggleSection,
  undo,
  type History,
} from "./page-editor";
import { checkTemplate, pageSaveSchema, stampDate } from "./page-input";

const start = () => [newSection("hero", "a"), newSection("usps", "b"), newSection("text", "c")];
const ids = (s: { id: string }[]) => s.map((x) => x.id);

describe("Seiten-Editor: Abschnitte", () => {
  it("fügt hinter dem gewählten ein, sonst am Ende, mit neuer ID", () => {
    const s = addSection(start(), "latest", "a");
    expect(s.map((x) => x.type)).toEqual(["hero", "latest", "usps", "text"]);
    expect(s[1]!.id).toMatch(/^latest-[a-z0-9]+$/);
    expect(addSection(start(), "latest").at(-1)!.type).toBe("latest");
  });

  it("verschiebt, auch an die Ränder, und lässt Unmögliches unverändert", () => {
    expect(ids(moveSection(start(), "c", 0))).toEqual(["c", "a", "b"]);
    const s = start();
    expect(moveSection(s, "a", -1)).toBe(s);
    expect(moveSection(s, "x", 1)).toBe(s);
  });

  it("dupliziert mit neuer ID und eigenem Inhalt", () => {
    const s = duplicateSection(setSectionSetting(start(), "a", "title", "Hallo"), "a");
    expect(s).toHaveLength(4);
    expect(s[1]!.id).not.toBe("a");
    expect(s[1]!.settings.title).toBe("Hallo");
    const changed = setSectionSetting(s, s[1]!.id, "title", "Anders");
    expect(changed[0]!.settings.title).toBe("Hallo");
  });

  it("blendet aus und löscht", () => {
    expect(toggleSection(start(), "b")[1]!.visible).toBe(false);
    expect(ids(removeSection(start(), "b"))).toEqual(["a", "c"]);
  });

  it("hält die Höchstzahl ein", () => {
    const full = Array.from({ length: TEMPLATE_LIMITS.sections }, (_, i) =>
      newSection("text", `t-${i}`),
    );
    expect(addSection(full, "hero")).toBe(full);
    expect(duplicateSection(full, "t-0")).toBe(full);
  });
});

describe("Seiten-Editor: Blöcke", () => {
  it("fügt mit Standardwerten hinzu, verschiebt, dupliziert, ändert", () => {
    let s = addBlock(start(), "b", "usp");
    const usps = s[1]!.blocks;
    expect(usps).toHaveLength(4);
    expect(usps.at(-1)!.settings).toEqual({ text: "" });
    const last = usps.at(-1)!.id;
    s = setBlockSetting(s, "b", last, "text", "Gratis");
    s = moveBlock(s, "b", last, 0);
    expect(s[1]!.blocks[0]!.settings.text).toBe("Gratis");
    s = duplicateBlock(s, "b", last);
    expect(s[1]!.blocks[1]!.settings.text).toBe("Gratis");
    expect(new Set(ids(s[1]!.blocks)).size).toBe(s[1]!.blocks.length);
  });

  it("kein Block, den der Abschnitt nicht kennt, und nicht über die Höchstzahl", () => {
    const s = start();
    expect(addBlock(s, "a", "usp")[0]!.blocks).toEqual([]);
    let full = s;
    for (let i = 0; i < 10; i++) full = addBlock(full, "b", "usp");
    expect(full[1]!.blocks).toHaveLength(6);
  });

  it("was der Editor baut, übersteht die Prüfung des Servers unverändert", () => {
    let s = addSection(start(), "latest");
    s = addBlock(s, "b", "usp");
    s = duplicateSection(s, "b");
    expect(resolveTemplate(JSON.parse(JSON.stringify(s)))).toEqual(s);
  });
});

describe("Rückgängig und Wiederholen", () => {
  it("geht zurück und vor; eine neue Änderung löscht die Zukunft", () => {
    let h: History = { past: [], present: start(), future: [] };
    const first = h.present;
    h = record(h, toggleSection(h.present, "a"));
    h = record(h, removeSection(h.present, "b"));
    h = undo(undo(h));
    expect(h.present).toBe(first);
    h = redo(h);
    expect(h.present[0]!.visible).toBe(false);
    h = record(h, addSection(h.present, "latest"));
    expect(h.future).toEqual([]);
    expect(undo({ past: [], present: first, future: [] }).present).toBe(first);
  });

  it("merkt sich höchstens HISTORY_LIMIT Schritte", () => {
    let h: History = { past: [], present: start(), future: [] };
    for (let i = 0; i < HISTORY_LIMIT + 10; i++) h = record(h, toggleSection(h.present, "a"));
    expect(h.past).toHaveLength(HISTORY_LIMIT);
  });
});

describe("Eingabe beim Speichern", () => {
  const dir = "tenants/t1/theme";
  const img = (basePath: string) => ({ basePath, widths: [640], width: 800, height: 600 });

  it("Bilder nur aus dem eigenen Theme-Ordner", () => {
    const own = checkTemplate([{ type: "hero", settings: { image: img(`${dir}/x`) } }], dir);
    expect(own.ok).toBe(true);
    const foreign = checkTemplate(
      [{ type: "hero", settings: { image: img("tenants/t2/theme/x") } }],
      dir,
    );
    expect(foreign).toEqual({ ok: false, error: "Bilder bitte über „Bild wählen“ einfügen." });
    // Kein Ausweg über einen Ordner mit gleichem Anfang
    expect(
      checkTemplate([{ type: "hero", settings: { image: img(`${dir}-fremd/x`) } }], dir).ok,
    ).toBe(false);
  });

  it("im Kopfbereich nur, was dort stehen darf", () => {
    const r = checkTemplate([{ type: "hero" }, { type: "announcement" }], dir, "header");
    expect(r.ok && r.sections.map((x) => x.type)).toEqual(["announcement"]);
  });

  it("Form und Grenzen", () => {
    const ok = { target: "home", sections: [], stamp: "" };
    expect(pageSaveSchema.safeParse(ok).success).toBe(true);
    expect(
      pageSaveSchema.safeParse({ ...ok, target: "0b6c2a8e-6a4f-4f53-9d1e-2b8f1c3d4e5f" }).success,
    ).toBe(true);
    expect(pageSaveSchema.safeParse({ ...ok, target: "header" }).success).toBe(true);
    expect(pageSaveSchema.safeParse({ ...ok, target: "../x" }).success).toBe(false);
    expect(pageSaveSchema.safeParse({ ...ok, sections: "x" }).success).toBe(false);
    const many = Array.from({ length: TEMPLATE_LIMITS.sections + 1 }, () => ({}));
    expect(pageSaveSchema.safeParse({ ...ok, sections: many }).success).toBe(false);
    expect(stampDate("")).toBeNull();
    expect(stampDate("kaputt")).toBeNull();
    expect(stampDate("2026-12-08T10:00:00.000Z")?.toISOString()).toBe("2026-12-08T10:00:00.000Z");
  });
});
