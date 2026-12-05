import { createCipheriv, createHash, hkdfSync, randomBytes } from "node:crypto";
import { symmetricEncrypt } from "better-auth/crypto";
import { describe, expect, it } from "vitest";
import {
  classifyClientSecret,
  derivedKeyring,
  isCurrent,
  loadSecretKeys,
  open,
  openBetterAuthSecret,
  openClientSecret,
  parseKeyring,
  seal,
  sealContext,
  type SecretKeys,
} from "./secret-box.js";

const TENANT = "11111111-1111-4111-8111-111111111111";
const CTX = sealContext("webhook_endpoints.secret_encrypted", TENANT);
const AUTH = "a".repeat(40);
const key = () => randomBytes(32).toString("base64");
const K1 = `k1:${key()}`;
const K0 = `k0:${key()}`;
const keys = (spec: string, legacy: string[] = []): SecretKeys =>
  loadSecretKeys({ encryptionKeys: spec, production: true, devSecret: "", legacy });

/** Altformat bis 11/2026 (v1.<iv>.<tag>.<daten>) */
function sealDotted(plain: string, secret: string): string {
  const iv = randomBytes(12);
  const k = createHash("sha256").update(`wawisys:secret-box:${secret}`).digest();
  const cipher = createCipheriv("aes-256-gcm", k, iv);
  const data = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return ["v1", iv, cipher.getAuthTag(), data]
    .map((p) => (typeof p === "string" ? p : p.toString("base64url")))
    .join(".");
}

/** Zwischenformat v1:<Fingerabdruck>:… (Schlüssel per HKDF aus dem Env-Geheimnis) */
function sealFingerprint(plain: string, secret: string, context: string): string {
  const h = (info: string, n: number) =>
    Buffer.from(hkdfSync("sha256", secret, "wawisys:secret-box", info, n));
  const nonce = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", h("aes-256-gcm", 32), nonce);
  cipher.setAAD(Buffer.from(context));
  const data = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  const payload = Buffer.concat([nonce, data, cipher.getAuthTag()]).toString("base64url");
  return `v1:${h("key-id", 6).toString("base64url")}:${payload}`;
}

describe("secret-box", () => {
  it("verschlüsselt im Format v1:<keyId>:<payload> mit dem ersten Schlüssel", () => {
    const k = keys(`${K1},${K0}`);
    const sealed = seal("whsec_geheim", k, CTX);
    expect(sealed).toMatch(/^v1:k1:[A-Za-z0-9_-]+$/);
    expect(sealed).not.toContain("geheim");
    expect(open(sealed, k, CTX)).toBe("whsec_geheim");
    expect(isCurrent(sealed, k)).toBe(true);
  });

  it("nimmt für gleichen Klartext jedes Mal einen neuen Nonce", () => {
    const k = keys(K1);
    const nonce = (s: string) => Buffer.from(s.split(":")[2]!, "base64url").subarray(0, 12);
    expect(nonce(seal("x", k, CTX)).equals(nonce(seal("x", k, CTX)))).toBe(false);
  });

  it("erkennt Manipulation (Tag-Fehler)", () => {
    const k = keys(K1);
    const [v, id, payload] = seal("whsec_geheim", k, CTX).split(":");
    const raw = Buffer.from(payload!, "base64url");
    raw[14] = raw[14]! ^ 1;
    expect(() => open(`${v}:${id}:${raw.toString("base64url")}`, k, CTX)).toThrow();
  });

  it("schlägt mit falschem Kontext oder fremdem Schlüssel fehl", () => {
    const k = keys(K1);
    const sealed = seal("whsec_geheim", k, CTX);
    expect(() =>
      open(sealed, k, sealContext("webhook_endpoints.secret_encrypted", "andere")),
    ).toThrow();
    expect(() => open(sealed, k, sealContext("import_sources.secret_encrypted", TENANT))).toThrow();
    expect(() => open(sealed, keys(`k1:${key()}`), CTX)).toThrow();
    expect(() => open(sealed, keys(`k2:${key()}`), CTX)).toThrow();
  });

  it("Rotation: Werte unter dem alten Schlüssel bleiben lesbar, neue nehmen den neuen", () => {
    const old = seal("geheim", keys(K0), CTX);
    const rotated = keys(`k2:${key()},${K0}`);
    expect(open(old, rotated, CTX)).toBe("geheim");
    expect(isCurrent(old, rotated)).toBe(false);
    expect(seal("geheim", rotated, CTX).startsWith("v1:k2:")).toBe(true);
  });

  it("liest beide Altformate mit dem alten Env-Geheimnis", () => {
    const k = keys(K1, [AUTH]);
    expect(open(sealDotted("alt", AUTH), k, CTX)).toBe("alt");
    expect(open(sealFingerprint("zwischen", AUTH, CTX), k, CTX)).toBe("zwischen");
    expect(() => open(sealDotted("alt", AUTH), keys(K1), CTX)).toThrow();
    expect(() => open(sealFingerprint("zwischen", AUTH, "anders"), k, CTX)).toThrow();
  });

  it("prüft ENCRYPTION_KEYS und verlangt sie in Produktion", () => {
    expect(() => parseKeyring("k1:kurz")).toThrow();
    expect(() => parseKeyring(`K1:${key()}`)).toThrow();
    expect(() => parseKeyring(`${K1},${K1}`)).toThrow();
    expect(parseKeyring(`${K1},${K0}`).active).toBe("k1");
    expect(() =>
      loadSecretKeys({ encryptionKeys: "", production: true, devSecret: AUTH, legacy: [] }),
    ).toThrow();
    const dev = loadSecretKeys({
      encryptionKeys: undefined,
      production: false,
      devSecret: AUTH,
      legacy: [],
    });
    expect(dev.keyring.active).toBe("dev");
    expect(dev.keyring.keys.get("dev")!.equals(derivedKeyring(AUTH).keys.get("dev")!)).toBe(true);
  });
});

describe("OAuth-Client-Secrets", () => {
  it("liest Better Auths Verschlüsselung und erkennt Hash und Klartext", async () => {
    const stored = await symmetricEncrypt({ key: AUTH, data: "client-geheim" });
    expect(classifyClientSecret(stored)).toBe("better-auth");
    expect(openBetterAuthSecret(stored, AUTH)).toBe("client-geheim");
    expect(openClientSecret(stored, keys(K1, [AUTH]))).toBe("client-geheim");
    expect(() => openClientSecret(stored, keys(K1, ["b".repeat(40)]))).toThrow();
    expect(classifyClientSecret(createHash("sha256").update("x").digest("base64url"))).toBe(
      "hashed",
    );
    expect(classifyClientSecret("abcdefghijklmnopqrstuvwxyzABCDEF")).toBe("plain");
    expect(classifyClientSecret(seal("x", keys(K1), "oauth_client.client_secret"))).toBe("sealed");
  });
});
