import { describe, expect, it, vi } from "vitest";

vi.mock("./db", () => ({ db: {} }));
const { findIngress, syncShopDomains } = await import("./shop-domains");

const config = {
  token: "t",
  projectId: "p",
  containerId: "c",
  baseHost: "wawisys.com",
};

function fakeApi(existing: string[], failFor: string[] = []) {
  const created: string[] = [];
  const fetchImpl = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
    const u = String(url);
    if (init?.method === "GET") {
      expect(u).toContain("containerId=c");
      return Response.json(existing.map((hostname, i) => ({ id: `id-${i}`, hostname })));
    }
    const body = JSON.parse(String(init?.body)) as { hostname: string; paths: unknown };
    if (failFor.includes(body.hostname))
      return Response.json({ message: "kaputt" }, { status: 500 });
    if (existing.includes(body.hostname)) return Response.json({}, { status: 409 });
    created.push(body.hostname);
    expect(body.paths).toEqual([
      { path: "/", target: { container: { id: "c", portProtocol: "3000/tcp" } } },
    ]);
    return Response.json({ id: "x" }, { status: 201 });
  });
  return { fetchImpl: fetchImpl as unknown as typeof fetch, created };
}

describe("syncShopDomains", () => {
  it("legt nur fehlende Subdomains an", async () => {
    const api = fakeApi(["demo.wawisys.com"]);
    const result = await syncShopDomains(["demo", "nordfaden", "beispiel"], config, api.fetchImpl);
    expect(api.created).toEqual(["nordfaden.wawisys.com", "beispiel.wawisys.com"]);
    expect(result).toEqual({ created: api.created, failed: [] });
  });

  it("ein Fehler bricht den Lauf nicht ab", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const api = fakeApi([], ["a.wawisys.com"]);
    const result = await syncShopDomains(["a", "b"], config, api.fetchImpl);
    expect(result).toEqual({ created: ["b.wawisys.com"], failed: ["a.wawisys.com"] });
  });
});

describe("findIngress", () => {
  it("findet einen vorhandenen Ingress unabhängig von Groß- und Kleinschreibung", async () => {
    const api = fakeApi(["demo.wawisys.com", "www.Beispiel.de"]);
    expect(await findIngress(config, "www.beispiel.de", api.fetchImpl)).toBe("id-1");
    expect(await findIngress(config, "beispiel.de", api.fetchImpl)).toBeNull();
    expect(api.created).toEqual([]);
  });
});
