import { describe, expect, it, vi } from "vitest";

vi.mock("./env", () => ({ env: { NODE_ENV: "test" } }));
const { strictFetch, SafeFetchError } = await import("./safe-fetch");

describe("strictFetch", () => {
  it("nur https, keine Zugangsdaten in der Adresse", async () => {
    await expect(strictFetch("http://example.com/")).rejects.toThrow(/https/);
    await expect(strictFetch("https://a:b@example.com/")).rejects.toThrow(/Zugangsdaten/);
  });

  it.each([
    "https://127.0.0.1/",
    "https://[::1]/",
    "https://[::ffff:127.0.0.1]/",
    "https://[::ffff:a9fe:a9fe]/latest/meta-data/",
    "https://169.254.169.254/",
  ])("IP in der Adresse: %s gesperrt", async (url) => {
    await expect(strictFetch(url)).rejects.toThrow(SafeFetchError);
  });

  it("Hostname, der intern auflöst, scheitert beim Verbindungsaufbau", async () => {
    // localhost → 127.0.0.1/::1: die Sperre sitzt in der DNS-Auflösung des Sockets
    await expect(strictFetch("https://localhost:9/")).rejects.toThrow(/Interne Adressen/);
  });
});
