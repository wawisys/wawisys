import { describe, expect, it } from "vitest";
import { parseConsentConfig, serviceHosts } from "@wawisys/consent";
import { buildCsp } from "./csp";

describe("CSP je Shop (K1)", () => {
  it("ohne Dienste: kein fremder Host", () => {
    const csp = buildCsp();
    expect(csp).toContain("default-src 'self'");
    expect(csp).toContain("connect-src 'self';");
    // Kamera-Suche (Sprint Q9): WebAssembly vom eigenen Server, aber kein eval für Skripte
    expect(csp).toContain("'wasm-unsafe-eval'");
    expect(csp).not.toContain("'unsafe-eval'");
    // Skripte, Verbindungen, Bilder ohne fremde Hosts; Frames nur für Zwei-Klick-Einbettungen
    for (const directive of ["script-src", "connect-src", "img-src"]) {
      const value = csp.split("; ").find((d) => d.startsWith(directive))!;
      expect(value).not.toMatch(/https:\/\//);
    }
    expect(csp).toContain(
      "frame-src 'self' https://www.youtube-nocookie.com https://player.vimeo.com https://www.google.com;",
    );
  });

  it("Einbetten nur durch sich selbst, im Editor-Modus zusätzlich durch den Admin", () => {
    expect(buildCsp()).toMatch(/frame-ancestors 'self'$/);
    expect(buildCsp(undefined, "https://app.wawisys.com")).toMatch(
      /frame-ancestors 'self' https:\/\/app\.wawisys\.com$/,
    );
  });

  it("Shop-Blöcke von Apps (F3): nur als Rahmen, nie Skripte oder Verbindungen", () => {
    const csp = buildCsp({ script: [], connect: [], img: [], frame: ["https://app.example.com"] });
    expect(csp.split("; ").filter((d) => d.includes("app.example.com"))).toEqual([
      expect.stringMatching(/^frame-src /),
    ]);
  });

  it("öffnet genau die Hosts der eingetragenen Dienste", () => {
    const csp = buildCsp(
      serviceHosts(
        parseConsentConfig({
          integrations: { matomoUrl: "https://stats.mein-shop.de", matomoSiteId: "1" },
        }),
      ),
    );
    expect(csp).toContain(
      "script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval' https://stats.mein-shop.de;",
    );
    expect(csp).toContain("connect-src 'self' https://stats.mein-shop.de;");
    expect(csp).not.toContain("googletagmanager");
    expect(csp).not.toContain("facebook");
  });
});
