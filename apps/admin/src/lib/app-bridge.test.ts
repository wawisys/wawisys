import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { bridgePath, frameHeight, readBridgeRequest } from "./app-bridge";
import { newSessionSecret, signAppSession } from "./app-session";
import { pageUrlProblem } from "./custom-apps";

describe("App-Seiten: Brücke und Ausweis (F2)", () => {
  it("nimmt nur bekannte, vollständige Nachrichten an", () => {
    const base = { wawisys: 1, id: "1" };
    expect(readBridgeRequest({ ...base, type: "token" })).toEqual({ type: "token", id: "1" });
    expect(readBridgeRequest({ ...base, type: "toast", message: " Hallo " })).toMatchObject({
      message: "Hallo",
      tone: "info",
    });
    for (const bad of [
      null,
      "token",
      { id: "1", type: "token" },
      { ...base, type: "cookies" },
      { ...base, type: "toast", message: "" },
      { ...base, type: "toast", message: "x".repeat(301) },
      { ...base, type: "resize", height: Number.POSITIVE_INFINITY },
    ])
      expect(readBridgeRequest(bad), JSON.stringify(bad)).toBeNull();
  });

  it("öffnet nur Fachbereiche der Verwaltung", () => {
    expect(bridgePath("/bestellungen?q=1001")).toBe("/bestellungen?q=1001");
    expect(bridgePath("/artikel/abc")).toBe("/artikel/abc");
    for (const bad of [
      "//example.com/artikel",
      "https://example.com/artikel",
      "javascript:alert(1)",
      "/einstellungen/team",
      "/artikel/../einstellungen/team",
      "/app-verbinden?client_id=x",
      "/artikelx",
      "/",
    ])
      expect(bridgePath(bad), bad).toBeNull();
  });

  it("begrenzt die Höhe des Rahmens", () => {
    expect([10, 640.4, 1e9].map(frameHeight)).toEqual([200, 640, 10_000]);
  });

  it("signiert einen Ausweis für eine Minute, ohne Namen und E-Mail", () => {
    const secret = newSessionSecret();
    const token = signAppSession(
      secret,
      {
        issuer: "https://app.example.com",
        clientId: "wwc_1",
        subject: "u1",
        tenantId: "t1",
        installationId: "i1",
      },
      1000,
    );
    const [head, body, mac] = token.split(".") as [string, string, string];
    expect(mac).toBe(createHmac("sha256", secret).update(`${head}.${body}`).digest("base64url"));
    const claims = JSON.parse(Buffer.from(body, "base64url").toString());
    expect(claims).toEqual({
      iss: "https://app.example.com",
      aud: "wwc_1",
      sub: "u1",
      tenant_id: "t1",
      installation_id: "i1",
      iat: 1000,
      exp: 1060,
      jti: expect.any(String),
    });
  });

  it("App-Seite nur per https und nie auf der Domain der Verwaltung", () => {
    const own = "https://app.example.com";
    expect(pageUrlProblem("https://tool.example.com/seite", own, true)).toBeNull();
    expect(pageUrlProblem("http://localhost:4000/", "http://localhost:3100", false)).toBeNull();
    expect(pageUrlProblem("http://localhost:4000/", own, true)).toMatch(/https/);
    expect(pageUrlProblem("javascript:alert(1)", own, true)).toMatch(/https/);
    for (const bad of ["https://app.example.com/x", "https://app.example.com:8443/x"])
      expect(pageUrlProblem(bad, own, true), bad).toMatch(/eigenen Domain/);
  });
});
