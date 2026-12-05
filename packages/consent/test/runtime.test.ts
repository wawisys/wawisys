import { buildConsentHeadScript } from "../src/core/head-script";
import { createConsentRuntime, gcmState, type RuntimeCategory } from "../src/core/runtime";
import { defaultConsentConfig } from "../src/schema";

const categories: RuntimeCategory[] = [
  { key: "necessary", required: true, gcm: [], cookies: ["wws_consent"] },
  { key: "statistics", required: false, gcm: ["analytics_storage"], cookies: ["_ga", "_ga_*"] },
  {
    key: "marketing",
    required: false,
    gcm: ["ad_storage", "ad_user_data", "ad_personalization"],
    cookies: ["_fbp"],
  },
];

function clearCookies() {
  for (const c of document.cookie.split(";")) {
    const name = c.split("=")[0]?.trim();
    if (name) document.cookie = `${name}=; Max-Age=0; Path=/`;
  }
}

type W = Window & { dataLayer?: unknown[]; gtag?: (...a: unknown[]) => void; __ran?: string[] };
const w = window as W;

beforeEach(() => {
  clearCookies();
  document.head.innerHTML = "";
  document.body.innerHTML = "";
  w.dataLayer = [];
  w.__ran = [];
  w.gtag = function gtag() {
    // eslint-disable-next-line prefer-rest-params
    w.dataLayer!.push(arguments);
  };
});

const rt = (extra: Partial<Parameters<typeof createConsentRuntime>[0]> = {}) =>
  createConsentRuntime({
    version: 1,
    cookieName: "wws_consent",
    cookieDays: 365,
    categories,
    reloadOnRevoke: false,
    ...extra,
  });

describe("gcmState", () => {
  it("gewährt Signale nur für zugestimmte Kategorien", () => {
    expect(gcmState(categories, { marketing: true })).toEqual({
      analytics_storage: "denied",
      ad_storage: "granted",
      ad_user_data: "granted",
      ad_personalization: "granted",
    });
  });
});

describe("createConsentRuntime", () => {
  it("speichert die Auswahl im Cookie, notwendige immer true", () => {
    const r = rt();
    expect(r.current()).toBeNull();
    r.save({ statistics: true, necessary: false }, "custom");
    expect(r.current()).toEqual({ necessary: true, statistics: true, marketing: false });
    expect(r.has("necessary")).toBe(true);
    expect(r.has("marketing")).toBe(false);
  });

  it("ignoriert Cookies einer alten Version", () => {
    rt().save({ marketing: true }, "accept");
    expect(rt({ version: 2 }).current()).toBeNull();
  });

  it("aktiviert blockierte Skripte erst nach Einwilligung, in Reihenfolge", async () => {
    document.body.innerHTML = `
      <script type="text/plain" data-consent-category="marketing">document.body.dataset.ran=(document.body.dataset.ran||'')+'m1,'</script>
      <script type="text/plain" data-consent-category="statistics">document.body.dataset.ran=(document.body.dataset.ran||'')+'s1,'</script>
      <script type="text/plain" data-consent-category="marketing">document.body.dataset.ran=(document.body.dataset.ran||'')+'m2,'</script>`;
    const r = rt();
    r.init();
    await Promise.resolve();
    expect(document.body.dataset.ran ?? "").toBe("");
    r.save({ marketing: true }, "custom");
    await new Promise((res) => setTimeout(res, 0));
    expect(document.body.dataset.ran).toBe("m1,m2,");
    // nicht doppelt ausführen
    r.save({ marketing: true, statistics: true }, "accept");
    await new Promise((res) => setTimeout(res, 0));
    expect(document.body.dataset.ran).toBe("m1,m2,s1,");
  });

  it("sendet Consent-Mode-Update und dataLayer-Event", () => {
    rt().save({ statistics: true }, "custom");
    const consentCalls = w.dataLayer!.filter(
      (x) => (x as IArguments)[0] === "consent",
    ) as IArguments[];
    expect(consentCalls.at(-1)?.[2]).toMatchObject({
      analytics_storage: "granted",
      ad_storage: "denied",
    });
    expect(w.dataLayer!.some((x) => (x as { event?: string }).event === "consent_update")).toBe(
      true,
    );
  });

  it("löscht Cookies widerrufener Kategorien (inkl. Platzhalter)", () => {
    const r = rt();
    r.save({ statistics: true, marketing: true }, "accept");
    document.cookie = "_ga=1; Path=/";
    document.cookie = "_ga_ABC=1; Path=/";
    document.cookie = "_fbp=1; Path=/";
    r.save({ statistics: false, marketing: true }, "custom");
    expect(document.cookie).not.toContain("_ga");
    expect(document.cookie).toContain("_fbp");
    expect(document.cookie).toContain("wws_consent");
  });

  it("protokolliert per fetch an den Log-Endpoint", () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response("{}"));
    vi.stubGlobal("fetch", fetchMock);
    rt({ logUrl: "/api/consent" }).save({}, "reject");
    expect(fetchMock).toHaveBeenCalledOnce();
    const body = JSON.parse(fetchMock.mock.calls[0]![1].body as string);
    expect(body).toMatchObject({ method: "reject", c: { necessary: true, marketing: false } });
    vi.unstubAllGlobals();
  });
});

describe("buildConsentHeadScript", () => {
  it("setzt Defaults auf denied und übernimmt vorhandene Einwilligung sofort", () => {
    rt().save({ marketing: true }, "custom");
    w.dataLayer = [];
    delete w.gtag;
    new Function(buildConsentHeadScript(defaultConsentConfig()))();
    const calls = w.dataLayer!.map((x) => Array.from(x as IArguments));
    expect(calls[0]).toEqual([
      "consent",
      "default",
      expect.objectContaining({
        ad_storage: "denied",
        analytics_storage: "denied",
        security_storage: "granted",
      }),
    ]);
    const update = calls.find((c) => c[1] === "update");
    expect(update?.[2]).toMatchObject({ ad_storage: "granted", analytics_storage: "denied" });
  });

  it("escaped </script> in Konfigurationswerten", () => {
    const cfg = defaultConsentConfig();
    cfg.general.cookieName = "x";
    cfg.categories[0]!.key = "a</script>";
    expect(buildConsentHeadScript(cfg)).not.toContain("</script>");
  });
});
