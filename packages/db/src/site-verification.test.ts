import { describe, expect, it } from "vitest";
import { cleanSiteVerification, parseVerificationCode, verificationMetadata } from "./seo-rules.js";

describe("Bestätigungs-Tags", () => {
  it("nimmt den Code oder löst ihn aus dem ganzen Meta-Tag", () => {
    expect(parseVerificationCode("google", "  abcDEF_123-xyz  ")).toBe("abcDEF_123-xyz");
    expect(
      parseVerificationCode(
        "google",
        '<meta name="google-site-verification" content="Ab12_cd-EF34gh" />',
      ),
    ).toBe("Ab12_cd-EF34gh");
    expect(
      parseVerificationCode(
        "meta",
        "<meta name='facebook-domain-verification' content='x1y2z3w4'>",
      ),
    ).toBe("x1y2z3w4");
    expect(
      parseVerificationCode("bing", '<meta name="msvalidate.01" content="0A1B2C3D4E5F" />'),
    ).toBe("0A1B2C3D4E5F");
    expect(
      parseVerificationCode("pinterest", '<meta name="p:domain_verify" content="abcdef0123"/>'),
    ).toBe("abcdef0123");
    expect(parseVerificationCode("bing", "   ")).toBe("");
  });

  it("weist fremde Tags und Code ab", () => {
    // Tag einer anderen Plattform im falschen Feld
    expect(
      parseVerificationCode("google", '<meta name="msvalidate.01" content="0A1B2C3D4E5F" />'),
    ).toBeNull();
    expect(parseVerificationCode("google", '"><script>alert(1)</script>')).toBeNull();
    expect(parseVerificationCode("meta", "abc def ghi")).toBeNull();
    expect(parseVerificationCode("meta", "kurz")).toBeNull();
    expect(
      parseVerificationCode("google", '<meta name="google-site-verification" content="a\\"b" />'),
    ).toBeNull();
  });

  it("Metadaten: Google eigen, die anderen unter ihrem Meta-Namen; Ungültiges fällt weg", () => {
    expect(verificationMetadata({})).toEqual({});
    expect(verificationMetadata(null)).toEqual({});
    expect(
      verificationMetadata({
        google: "Ab12_cd-EF34gh",
        meta: "x1y2z3w4",
        bing: "0A1B2C3D4E5F",
        pinterest: "<script>",
        other: "abcdefgh",
      }),
    ).toEqual({
      google: "Ab12_cd-EF34gh",
      other: { "facebook-domain-verification": "x1y2z3w4", "msvalidate.01": "0A1B2C3D4E5F" },
    });
    expect(cleanSiteVerification({ bing: 42, meta: "x1y2z3w4" })).toEqual({ meta: "x1y2z3w4" });
  });
});
