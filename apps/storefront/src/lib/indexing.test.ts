import { describe, expect, it } from "vitest";
import { AI_CRAWLERS, robotsTxt, shopRobots } from "./indexing";

const ORIGIN = "https://shop.example";
const NOINDEX = { index: false, follow: false };

describe("Suchmaschinen je Shop", () => {
  it("sperrt Entwürfe ganz, auch wenn die Aufnahme eingeschaltet ist", () => {
    const state = { live: false, searchIndexing: true };
    expect(shopRobots(state)).toEqual(NOINDEX);
    expect(robotsTxt(state, ORIGIN)).toBe("User-agent: *\nDisallow: /\n");
  });

  it("geöffnet ohne Aufnahme: noindex, aber lesbar und ohne Sitemap", () => {
    const state = { live: true, searchIndexing: false };
    expect(shopRobots(state)).toEqual(NOINDEX);
    expect(robotsTxt(state, ORIGIN)).toBe("User-agent: *\nAllow: /\n");
  });

  it("geöffnet mit Aufnahme: frei, mit Sitemap; Vorschau bleibt noindex", () => {
    const state = { live: true, searchIndexing: true };
    expect(shopRobots(state)).toBeUndefined();
    expect(robotsTxt(state, ORIGIN)).toContain("Sitemap: https://shop.example/sitemap.xml");
    expect(shopRobots({ ...state, preview: true })).toEqual(NOINDEX);
  });

  it("KI-Crawler gesperrt: eigene Gruppen mit Disallow, Google und Bing bleiben frei", () => {
    const text = robotsTxt({ live: true, searchIndexing: true, aiCrawlers: false }, ORIGIN);
    for (const bot of AI_CRAWLERS) expect(text).toContain(`User-agent: ${bot}\nDisallow: /\n`);
    expect(text).toContain("User-agent: *\nAllow: /");
    expect(text).not.toContain("Googlebot");
    expect(robotsTxt({ live: true, searchIndexing: true }, ORIGIN)).not.toContain("GPTBot");
  });
});
