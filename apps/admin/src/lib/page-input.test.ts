import { describe, expect, it } from "vitest";
import { newSection } from "@wawisys/db/sections";
import { checkTemplate, resolveImageIds } from "./page-input";

/* Phase W, W5: Claude gibt Bilder als Kennung an, der Editor als Bild-Objekt */
const IMG = { basePath: "t1/theme/abc", widths: [640, 1280], width: 1600, height: 900 };
const pick = async (id: string) => (id === "banner-abc" ? IMG : null);

describe("Bilder per Kennung", () => {
  it("ersetzt Kennungen in Abschnitten und Blöcken, lässt Bild-Objekte und Texte stehen", async () => {
    const steps = newSection("steps", "s");
    steps.blocks[0]!.settings.image = "banner-abc";
    const result = await resolveImageIds(
      [
        { id: "h", type: "hero", settings: { title: "banner-abc", image: "banner-abc" } },
        { id: "p", type: "promo", settings: { image: IMG } },
        steps,
      ],
      pick,
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const checked = checkTemplate(result.sections, "t1/theme");
    expect(checked.ok).toBe(true);
    if (!checked.ok) return;
    const [hero, promo, step] = checked.sections;
    expect(hero!.settings).toMatchObject({ title: "banner-abc", image: IMG });
    expect(promo!.settings.image).toEqual(IMG);
    expect(step!.blocks[0]!.settings.image).toEqual(IMG);
  });

  it("unbekannte Kennung ist ein Fehler, kein stilles Weglassen", async () => {
    const result = await resolveImageIds(
      [{ id: "h", type: "hero", settings: { image: "gibt-es-nicht" } }],
      pick,
    );
    expect(result).toEqual({ ok: false, error: expect.stringContaining("gibt-es-nicht") });
  });

  it("fremde Bildpfade lehnt die Prüfung weiter ab", () => {
    const checked = checkTemplate(
      [{ id: "h", type: "hero", settings: { image: { ...IMG, basePath: "t2/theme/x" } } }],
      "t1/theme",
    );
    expect(checked.ok).toBe(false);
  });
});
