import { describe, expect, it } from "vitest";
import { absoluteHref, renderNewsletterMail, type NewsletterMailInput } from "./newsletter-render";

const base: NewsletterMailInput = {
  shop: { name: "Nordfaden", url: "https://nordfaden.wawisys.com" },
  company: {
    legalName: "Nordfaden GmbH",
    street: "Hafenstraße 1",
    postalCode: "20457",
    city: "Hamburg",
    email: "hallo@nordfaden.de",
  },
  campaign: {
    subject: "Neu im Dezember",
    preheader: "Drei neue Garne",
    body: [
      "## Frisch eingetroffen",
      "",
      "Unsere **Wintergarne** sind da. [Hier ansehen](/kategorie/garne)",
      "",
      "- Merino",
      "- Alpaka",
      "",
      "![Garnknäuel](/media/t1/garn.webp)",
      "",
      "@youtube(dQw4w9WgXcQ)",
      "",
      "<script>alert(1)</script>",
    ].join("\n"),
    ctaLabel: "Zum Shop",
    ctaHref: "/alle",
  },
  unsubscribeUrl: "https://nordfaden.wawisys.com/newsletter/abmelden/abc",
};

describe("Newsletter-Mail", () => {
  it("macht eigene Pfade zu vollen Adressen und lässt fremde Schemata weg", () => {
    expect(absoluteHref("/alle", "https://x.wawisys.com")).toBe("https://x.wawisys.com/alle");
    expect(absoluteHref("/alle", "http://localhost:3101/s/demo")).toBe(
      "http://localhost:3101/s/demo/alle",
    );
    expect(absoluteHref("mailto:a@b.de", "https://x")).toBe("mailto:a@b.de");
    expect(absoluteHref("javascript:alert(1)", "https://x")).toBeNull();
  });

  it("rendert Text, Links, Liste, Bild und Knopf; HTML im Text wird nicht ausgeführt", () => {
    const mail = renderNewsletterMail(base);
    expect(mail.subject).toBe("Neu im Dezember");
    expect(mail.html).toContain("<strong>Wintergarne</strong>");
    expect(mail.html).toContain('href="https://nordfaden.wawisys.com/kategorie/garne"');
    expect(mail.html).toContain("<li");
    expect(mail.html).toContain('src="https://nordfaden.wawisys.com/media/t1/garn.webp"');
    expect(mail.html).toContain('href="https://nordfaden.wawisys.com/alle"');
    expect(mail.html).toContain("Drei neue Garne");
    expect(mail.html).not.toContain("<script>");
    expect(mail.html).toContain("&lt;script&gt;");
    expect(mail.html).not.toContain("youtube");
  });

  it("Bilder kommen vom Host des Shops, auch im lokalen Pfad-Modus", () => {
    const mail = renderNewsletterMail({
      ...base,
      shop: { name: "Demo", url: "http://localhost:3101/s/demo" },
    });
    expect(mail.html).toContain('src="http://localhost:3101/media/t1/garn.webp"');
  });

  it("Fuß mit Grund, Abmelde-Link und Anbieterangaben – in HTML und Text", () => {
    const mail = renderNewsletterMail(base);
    for (const part of [mail.html, mail.text]) {
      expect(part).toContain("weil du dich für den Newsletter von Nordfaden angemeldet hast");
      expect(part).toContain("https://nordfaden.wawisys.com/newsletter/abmelden/abc");
      expect(part).toContain("Nordfaden GmbH");
      expect(part).toContain("20457 Hamburg");
    }
    expect(mail.text).toContain("Hier ansehen (https://nordfaden.wawisys.com/kategorie/garne)");
    expect(mail.text).toContain("- Merino");
    expect(mail.text).toContain("Zum Shop: https://nordfaden.wawisys.com/alle");
  });

  it("ohne Ziel kein Knopf", () => {
    const mail = renderNewsletterMail({
      ...base,
      campaign: { ...base.campaign, ctaHref: "" },
    });
    expect(mail.html).not.toContain(">Zum Shop<");
  });
});
