import { describe, expect, it } from "vitest";
import {
  contentPath,
  parseContent,
  parseInline,
  plainText,
  safeHref,
  safeImage,
} from "./content-rules.js";

describe("Textformat der Inhaltsseiten (U3)", () => {
  it("Überschriften, Absätze, Listen, Bilder, Einbettungen", () => {
    const blocks = parseContent(
      [
        "# Über uns",
        "",
        "Wir sind **Nordfaden** aus Berlin.\nSeit 2019.",
        "",
        "- Meersalz\n- Bergsalz",
        "1. Bestellen\n2. Genießen",
        "",
        "![Unser Laden](/media/tenants/t/content/abc-1200.webp)",
        "@youtube(dQw4w9WgXcQ)",
        "@maps(Hauptstr. 1, Berlin)",
      ].join("\n"),
    );
    expect(blocks.map((b) => b.type)).toEqual(["h2", "p", "ul", "ol", "img", "embed", "embed"]);
    expect(blocks[1]).toEqual({
      type: "p",
      lines: [
        [
          { type: "text", text: "Wir sind " },
          { type: "bold", text: "Nordfaden" },
          { type: "text", text: " aus Berlin." },
        ],
        [{ type: "text", text: "Seit 2019." }],
      ],
    });
    expect(blocks.at(-1)).toEqual({ type: "embed", kind: "maps", id: "Hauptstr. 1, Berlin" });
  });

  it("nichts Gefährliches: javascript-Links, fremde Bilder, ungültige Videos, HTML bleibt Text", () => {
    // Kein Link – nur Text bleibt übrig
    expect(parseInline("[klick](javascript:alert(1))").every((i) => i.type === "text")).toBe(true);
    expect(safeHref("//fremd.de")).toBeNull();
    expect(safeHref("/seite/kontakt")).toBe("/seite/kontakt");
    expect(safeImage("https://fremd.de/a.png")).toBeNull();
    expect(safeImage("/media/../etc/passwd.png")).toBeNull();
    expect(parseContent("![x](https://fremd.de/a.png)")).toEqual([]);
    expect(parseContent("@youtube(<script>)")).toEqual([]);
    expect(parseContent("<script>alert(1)</script>")).toEqual([
      { type: "p", lines: [[{ type: "text", text: "<script>alert(1)</script>" }]] },
    ]);
  });

  it("Kurztext ohne Auszeichnung", () => {
    expect(plainText("# Titel\n\nEin **fetter** [Link](/x).", 100)).toBe("Titel Ein fetter Link.");
    expect(plainText("a ".repeat(200), 20)).toHaveLength(20);
  });
});

describe("contentPath", () => {
  it("legt Seiten direkt hinter die Domain, Beiträge unter /blog", () => {
    expect(contentPath("page", "ueber-uns")).toBe("/ueber-uns");
    expect(contentPath("page", "brandnooz-xxl-classic-adventskalender-2026")).toBe(
      "/brandnooz-xxl-classic-adventskalender-2026",
    );
    expect(contentPath("post", "ueber-uns")).toBe("/blog/ueber-uns");
  });

  it("lässt Namen, die der Shop selbst braucht, unter /seite", () => {
    for (const slug of ["kasse", "impressum", "datenschutz", "produkt", "blog", "seite"])
      expect(contentPath("page", slug)).toBe(`/seite/${slug}`);
  });
});

describe("Video-Links (Q10)", () => {
  it("liest die üblichen YouTube- und Vimeo-Formen", async () => {
    const { parseVideoLink } = await import("./content-rules.js");
    const yt = { kind: "youtube", id: "bU2ldhPTTjY" };
    for (const link of [
      "https://youtu.be/bU2ldhPTTjY",
      "https://youtu.be/bU2ldhPTTjY?si=abc&t=10",
      "https://www.youtube.com/watch?v=bU2ldhPTTjY&list=x",
      "youtube.com/watch?v=bU2ldhPTTjY",
      "https://m.youtube.com/watch?v=bU2ldhPTTjY",
      "https://www.youtube.com/shorts/bU2ldhPTTjY",
      "https://www.youtube.com/embed/bU2ldhPTTjY",
      "https://www.youtube-nocookie.com/embed/bU2ldhPTTjY",
      "bU2ldhPTTjY",
    ])
      expect(parseVideoLink(link), link).toEqual(yt);
    expect(parseVideoLink("https://vimeo.com/76979871")).toEqual({ kind: "vimeo", id: "76979871" });
    expect(parseVideoLink("https://player.vimeo.com/video/76979871?h=1")).toEqual({
      kind: "vimeo",
      id: "76979871",
    });
    expect(parseVideoLink("https://vimeo.com/channels/staffpicks/76979871")).toEqual({
      kind: "vimeo",
      id: "76979871",
    });
  });

  it("lehnt alles andere ab", async () => {
    const { parseVideoLink } = await import("./content-rules.js");
    for (const link of [
      "",
      "https://example.com/watch?v=bU2ldhPTTjY",
      "https://youtube.com.evil.example/watch?v=bU2ldhPTTjY",
      "https://youtu.be/kurz",
      "https://www.youtube.com/watch?v=<script>",
      "https://vimeo.com/about",
      "javascript:alert(1)",
    ])
      expect(parseVideoLink(link), link).toBeNull();
  });
});
