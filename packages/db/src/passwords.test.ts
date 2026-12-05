import { hashPassword as betterAuthScrypt } from "better-auth/crypto";
import { describe, expect, it } from "vitest";
import { hashPassword, needsRehash, verifyPassword } from "./passwords.js";

describe("Passwörter", () => {
  it("hasht mit Argon2id (m=64 MiB, t=3, p=1) und prüft", async () => {
    const hash = await hashPassword("richtig-langes-passwort");
    expect(hash).toMatch(
      /^\$argon2id\$v=19\$m=65536,t=3,p=1\$[A-Za-z0-9+/]{22}\$[A-Za-z0-9+/]{43}$/,
    );
    expect(await verifyPassword({ hash, password: "richtig-langes-passwort" })).toBe(true);
    expect(await verifyPassword({ hash, password: "falsches-passwort" })).toBe(false);
    expect(needsRehash(hash)).toBe(false);
    // Zufälliges Salt
    expect(await hashPassword("richtig-langes-passwort")).not.toBe(hash);
  });

  it("prüft alte scrypt-Hashes von Better Auth und markiert sie zum Umstellen", async () => {
    const legacy = await betterAuthScrypt("altes-passwort-123");
    expect(await verifyPassword({ hash: legacy, password: "altes-passwort-123" })).toBe(true);
    expect(await verifyPassword({ hash: legacy, password: "altes-passwort-124" })).toBe(false);
    expect(needsRehash(legacy)).toBe(true);
  });

  it("lehnt kaputte oder überzogene Hashes ab, statt zu rechnen", async () => {
    expect(await verifyPassword({ hash: "", password: "x" })).toBe(false);
    expect(await verifyPassword({ hash: "kein-hash", password: "x" })).toBe(false);
    const huge = "$argon2id$v=19$m=99999999,t=3,p=1$c2FsdHNhbHRzYWx0c2FsdA$" + "A".repeat(43);
    expect(await verifyPassword({ hash: huge, password: "x" })).toBe(false);
    expect(needsRehash("$argon2id$v=19$m=19456,t=2,p=1$abc$def")).toBe(true);
  });
});
