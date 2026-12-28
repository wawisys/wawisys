import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/*
 * Next.js im standalone-Modus nimmt public/ nicht mit: Jede App mit public/ muss den Ordner im
 * Dockerfile kopieren, sonst fehlen Bilder wie die Video-Vorschau nur im Container.
 */
const apps = join(__dirname, "../../..");

describe("Dockerfiles", () => {
  const withPublic = readdirSync(apps).filter(
    (app) => existsSync(join(apps, app, "public")) && existsSync(join(apps, app, "Dockerfile")),
  );

  it("findet die Apps mit public/", () => {
    expect(withPublic).toContain("web");
  });

  it.each(withPublic)("%s kopiert public/ ins Image", (app) => {
    const dockerfile = readFileSync(join(apps, app, "Dockerfile"), "utf8");
    expect(dockerfile).toContain(`/repo/apps/${app}/public ./apps/${app}/public`);
  });
});
