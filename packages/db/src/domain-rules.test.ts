import { describe, expect, it } from "vitest";
import {
  choosePrimary,
  domainRecords,
  isApexDomain,
  parseDomainInput,
  wwwCompanion,
} from "./domain-rules.js";

describe("Domains", () => {
  it("normalisiert Eingaben", () => {
    expect(parseDomainInput(" https://Shop.Firma.de/produkte ", "wawisys.com")).toEqual({
      ok: true,
      hostname: "shop.firma.de",
    });
    expect(parseDomainInput("müller-shop.de", "wawisys.com")).toEqual({
      ok: true,
      hostname: "xn--mller-shop-9db.de",
    });
  });

  it("lehnt Ungültiges und eigene Adressen ab", () => {
    for (const bad of [
      "",
      "localhost",
      "192.168.1.1",
      "nordfaden.wawisys.com",
      "wawisys.com",
      "a..b",
    ]) {
      expect(parseDomainInput(bad, "wawisys.com").ok).toBe(false);
    }
  });

  it("nennt drei Einträge", () => {
    const records = domainRecords("shop.firma.de", "tok", "45.144.186.31", "domainVerification=x");
    expect(records.map((r) => [r.type, r.name, r.value])).toEqual([
      ["A", "shop.firma.de", "45.144.186.31"],
      ["TXT", "shop.firma.de", "domainVerification=x"],
      ["TXT", "_wawisys-verify.shop.firma.de", "tok"],
    ]);
  });

  it("braucht selbst gehostet keinen Nachweis für den Hoster", () => {
    const records = domainRecords("shop.firma.de", "tok", "203.0.113.5", null);
    expect(records.map((r) => [r.type, r.name, r.value])).toEqual([
      ["A", "shop.firma.de", "203.0.113.5"],
      ["TXT", "_wawisys-verify.shop.firma.de", "tok"],
    ]);
  });

  it("findet den www-Partner nur für Hauptdomains", () => {
    expect(isApexDomain("nordfaden.example")).toBe(true);
    expect(isApexDomain("firma.co.uk")).toBe(true);
    expect(isApexDomain("shop.firma.de")).toBe(false);
    expect(wwwCompanion("nordfaden.example")).toBe("www.nordfaden.example");
    expect(wwwCompanion("www.nordfaden.example")).toBe("nordfaden.example");
    expect(wwwCompanion("firma.co.uk")).toBe("www.firma.co.uk");
    expect(wwwCompanion("shop.firma.de")).toBeNull();
    expect(wwwCompanion("www.shop.firma.de")).toBeNull();
  });

  it("Hauptadresse wird die zuerst eingetragene, sobald sie aktiv ist", () => {
    const apex = { id: "a", createdAt: new Date(1), sslStatus: "pending", isPrimary: false };
    const www = { id: "w", createdAt: new Date(2), sslStatus: "active", isPrimary: false };
    expect(choosePrimary([www, apex])).toBeNull();
    expect(choosePrimary([www, { ...apex, sslStatus: "active" }])).toBe("a");
    expect(choosePrimary([{ ...www, isPrimary: true }, apex])).toBeNull();
  });
});
