import { describe, expect, it } from "vitest";
import { OFFICIAL_SOURCE_URL, sourceCodeUrl, versionLabel } from "@wawisys/ui/source-code";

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

describe("versionLabel (Stand unter „Mehr“)", () => {
  const sha = "3b9abe29c2dd7dda6594cff0ba1dc26f3d3a3865";

  it("Release-Image: Nummer und Commit", () => {
    expect(versionLabel("v0.1.3", sha)).toBe("wawisys v0.1.3 (Commit 3b9abe2)");
  });

  it("Image von main: nur der Commit", () => {
    expect(versionLabel("", sha)).toBe("wawisys, Stand 3b9abe2");
  });

  it("lokal ohne Build-Argumente", () => {
    expect(versionLabel(undefined, "dev")).toBe("wawisys, lokaler Entwicklungsstand");
    expect(versionLabel()).toBe("wawisys, lokaler Entwicklungsstand");
  });

  it("ignoriert Werte, die keine Version sind", () => {
    expect(versionLabel("latest", sha)).toBe("wawisys, Stand 3b9abe2");
    expect(versionLabel("v0.2.0-beta.1")).toBe("wawisys v0.2.0-beta.1");
  });
});
