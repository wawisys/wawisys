import { existsSync, readdirSync } from "node:fs";
import path from "node:path";
import { findApp } from "@wawisys/apps";
import { describe, expect, it } from "vitest";
import { helpSections } from "./help";

const APP_DIR = path.join(__dirname, "..", "app", "(app)");

/** Gibt es zu dieser Adresse eine Seite? Feste Ordner zuerst, sonst ein [Platzhalter] */
function routeExists(href: string): boolean {
  let dir = APP_DIR;
  for (const segment of href.split("/").filter(Boolean)) {
    const fixed = path.join(dir, segment);
    if (existsSync(fixed)) {
      dir = fixed;
      continue;
    }
    const dynamic = readdirSync(dir).find((d) => /^\[[^.]+\]$/.test(d));
    if (!dynamic) return false;
    // Apps: der Platzhalter passt nur zu einer App aus dem Katalog
    if (dir.endsWith(`${path.sep}apps`) && !findApp(segment)) return false;
    dir = path.join(dir, dynamic);
  }
  return existsSync(path.join(dir, "page.tsx"));
}

describe("Hilfe", () => {
  const sections = helpSections();

  it("gliedert in Erste Schritte, Warenwirtschaft, Shop, Apps und Anbindungen", () => {
    expect(sections.map((s) => s.title)).toEqual([
      "Erste Schritte",
      "Warenwirtschaft",
      "Shop",
      "Apps",
      "Anbindungen",
    ]);
  });

  it("jede Adresse führt zu einer Seite im Admin", () => {
    const missing = sections
      .flatMap((s) => s.topics.map((t) => t.href))
      .filter((href) => !routeExists(href));
    expect(missing).toEqual([]);
  });

  it("Content und Menü sind beschrieben, Apps kommen aus dem Katalog", () => {
    const hrefs = sections.flatMap((s) => s.topics.map((t) => t.href));
    expect(hrefs).toContain("/inhalte");
    expect(hrefs).toContain("/menue");
    expect(sections.find((s) => s.id === "apps")!.topics.map((t) => t.title)).toContain(
      "Cookie-Banner",
    );
  });
});
