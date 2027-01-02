import { describe, expect, it } from "vitest";
import { blockTtl, readAppBlock } from "./app-block-rules.js";

const URL_ = "https://app.example.com/block";
const read = (value: unknown) => readAppBlock(JSON.stringify(value), URL_);

describe("Blöcke von Apps im Shop (F3)", () => {
  it("liest Titel, Text, Tabelle und interaktiven Inhalt", () => {
    expect(
      read({
        title: " Größen ",
        text: "Fällt **klein** aus.",
        table: { columns: ["Größe", "Brust"], rows: [["S", 92]] },
        embed: { url: "https://app.example.com/rechner?p=1", label: "Rechner öffnen", height: 50 },
      }),
    ).toEqual({
      title: "Größen",
      text: "Fällt **klein** aus.",
      table: { columns: ["Größe", "Brust"], rows: [["S", "92"]] },
      embed: { url: "https://app.example.com/rechner?p=1", label: "Rechner öffnen", height: 120 },
    });
  });

  it("ohne Inhalt kein Block", () => {
    expect(read({})).toBeNull();
    expect(read({ title: "Nur Titel", text: "  " })).toBeNull();
    expect(read({ table: { columns: ["A"], rows: [] } })).toBeNull();
  });

  it("nimmt Einbettungen, Bilder, große Überschriften und unsichtbare Zeichen heraus", () => {
    expect(
      read({ text: "# Groß\n@youtube(abcdefghijk)\n ![x](/media/a.webp)\nText\u202e\u0007 hier" }),
    ).toMatchObject({ text: "## Groß\nText hier" });
  });

  it("lehnt falsche Formen mit Grund ab", () => {
    for (const bad of [
      [],
      "text",
      { title: "x".repeat(81) },
      { text: 5 },
      { text: "x".repeat(3001) },
      { table: { columns: ["A", "B"], rows: [["nur eins"]] } },
      { table: { columns: [{}], rows: [["a"]] } },
      { table: { columns: ["A"], rows: Array(41).fill(["a"]) } },
      { embed: { url: "https://boese.example.com/" } },
      { embed: { url: "javascript:alert(1)" } },
      { embed: { url: "https://u:p@app.example.com/" } },
    ])
      expect(read(bad), JSON.stringify(bad).slice(0, 60)).toBeTypeOf("string");
    expect(readAppBlock("<html>", URL_)).toMatch(/JSON/);
    expect(readAppBlock(" ".repeat(32_001), URL_)).toMatch(/groß/);
  });

  it("Gültigkeit zwischen 5 Minuten und einem Tag, ohne Angabe eine Stunde", () => {
    expect(blockTtl(null)).toBe(3600);
    expect(blockTtl("public, max-age=600")).toBe(600);
    expect(blockTtl("max-age=0")).toBe(300);
    expect(blockTtl("max-age=999999999")).toBe(86_400);
    expect(blockTtl("s-maxage=600")).toBe(3600);
  });
});
