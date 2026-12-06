import { describe, expect, it } from "vitest";
import { OFFICIAL_SOURCE_URL, sourceCodeUrl } from "@wawisys/ui/source-code";

describe("sourceCodeUrl (Link „Quellcode“, AGPL § 13)", () => {
  it("blendet den Link bei leerem SOURCE_URL aus", () => {
    expect(sourceCodeUrl("", "92ac4c788b8ef66b6fee2c7f784401f51a690413")).toBeNull();
  });

  it("zeigt beim offiziellen Repo auf den laufenden Commit", () => {
    expect(sourceCodeUrl(OFFICIAL_SOURCE_URL, "92ac4c788b8ef66b6fee2c7f784401f51a690413")).toBe(
      "https://github.com/wawisys/wawisys/tree/92ac4c788b8ef66b6fee2c7f784401f51a690413",
    );
  });

  it("zeigt ohne echten Commit (lokal „dev“) auf das Repo", () => {
    expect(sourceCodeUrl(OFFICIAL_SOURCE_URL, "dev")).toBe(OFFICIAL_SOURCE_URL);
    expect(sourceCodeUrl(`${OFFICIAL_SOURCE_URL}/`)).toBe(OFFICIAL_SOURCE_URL);
  });

  it("hängt bei einem eigenen Repo keinen fremden Commit an", () => {
    expect(sourceCodeUrl("https://git.firma.de/wawisys", "92ac4c7")).toBe(
      "https://git.firma.de/wawisys",
    );
  });
});
