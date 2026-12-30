import { describe, expect, it } from "vitest";
import { galleryRatio } from "./gallery";

describe("galleryRatio", () => {
  it("richtet sich nach dem Titelbild, begrenzt auf 4:5 bis 16:9", () => {
    expect(galleryRatio([{ width: 1200, height: 1200 }])).toBe(1);
    expect(
      galleryRatio([
        { width: 800, height: 1000 },
        { width: 1600, height: 900 },
      ]),
    ).toBe(0.8);
    expect(galleryRatio([{ width: 500, height: 2000 }])).toBe(0.8);
    expect(galleryRatio([{ width: 3000, height: 500 }])).toBe(1.778);
    expect(galleryRatio([])).toBe(0.8);
  });
});
