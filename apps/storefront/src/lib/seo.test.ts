import { describe, expect, it } from "vitest";
import { breadcrumbs } from "@/components/json-ld";
import { cx } from "./cx";

describe("cx", () => {
  it("verbindet nur gesetzte Klassen", () => {
    expect(cx("a", false, null, undefined, "", "b")).toBe("a b");
    expect(cx()).toBe("");
  });
});

describe("breadcrumbs", () => {
  it("nummeriert die Stufen ab 1 mit absoluten Adressen", () => {
    expect(
      breadcrumbs([
        { name: "Demo", url: "https://demo.wawisys.com/" },
        { name: "Salz", url: "https://demo.wawisys.com/kategorie/salz" },
      ]),
    ).toEqual({
      "@context": "https://schema.org",
      "@type": "BreadcrumbList",
      itemListElement: [
        { "@type": "ListItem", position: 1, name: "Demo", item: "https://demo.wawisys.com/" },
        {
          "@type": "ListItem",
          position: 2,
          name: "Salz",
          item: "https://demo.wawisys.com/kategorie/salz",
        },
      ],
    });
  });
});
