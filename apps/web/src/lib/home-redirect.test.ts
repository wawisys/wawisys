import { describe, expect, it } from "vitest";
import { homeRedirectTarget } from "./home-redirect";

describe("homeRedirectTarget", () => {
  const env = { HOME_REDIRECT_URL: "https://app.wawisys.com" };

  it("leitet nur die Startseite um", () => {
    expect(homeRedirectTarget("/", env)).toBe("https://app.wawisys.com/");
    expect(homeRedirectTarget("/impressum", env)).toBeNull();
    expect(homeRedirectTarget("/apps", env)).toBeNull();
  });

  it("bleibt aus ohne Ziel oder ohne https", () => {
    expect(homeRedirectTarget("/", {})).toBeNull();
    expect(homeRedirectTarget("/", { HOME_REDIRECT_URL: "" })).toBeNull();
    expect(homeRedirectTarget("/", { HOME_REDIRECT_URL: "http://app.wawisys.com" })).toBeNull();
    expect(homeRedirectTarget("/", { HOME_REDIRECT_URL: "kein-link" })).toBeNull();
  });
});
