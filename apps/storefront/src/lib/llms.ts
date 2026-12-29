import { effectiveDescription, type SeoEntry, type SeoKind } from "@wawisys/db/seo";

/*
 * llms.txt (llmstxt.org): kurze Übersicht des Shops für KI-Systeme – Name, Beschreibung,
 * häufige Fragen der Startseite und die wichtigsten Seiten mit einem Satz. Nur was Google auch
 * sehen darf: keine Entwürfe, inaktiven Artikel oder Seiten „nur für Mitglieder“.
 */

/** Große Kataloge: so viele Artikel höchstens, der Rest steht in der Sitemap */
export const LLMS_MAX_PRODUCTS = 300;

const SECTIONS: { kind: SeoKind; title: string }[] = [
  { kind: "category", title: "Kategorien" },
  { kind: "product", title: "Artikel" },
  { kind: "page", title: "Seiten" },
  { kind: "post", title: "Blog" },
];

const oneLine = (s: string) => s.replace(/\s+/g, " ").trim();
const md = (s: string) => oneLine(s).replace(/([[\]])/g, "\\$1");

export function llmsTxt(input: { shopName: string; origin: string; entries: SeoEntry[] }): string {
  const home = input.entries.find((e) => e.kind === "home");
  const homeDescription = home ? effectiveDescription(home, "").text : "";
  const lines = [`# ${md(input.shopName)}`, ""];
  if (homeDescription) lines.push(`> ${oneLine(homeDescription)}`, "");
  lines.push(
    `Online-Shop unter ${input.origin}/ – Versand und Zahlung: ${input.origin}/versand-zahlung, alle Artikel: ${input.origin}/alle.`,
    "",
  );
  if (home && home.faq.length > 0) {
    lines.push("## Häufige Fragen", "");
    for (const f of home.faq) lines.push(`- **${md(f.q)}** ${oneLine(f.a)}`);
    lines.push("");
  }
  for (const section of SECTIONS) {
    let entries = input.entries.filter((e) => e.kind === section.kind && !e.noindex);
    const more = section.kind === "product" && entries.length > LLMS_MAX_PRODUCTS;
    if (more) entries = entries.slice(0, LLMS_MAX_PRODUCTS);
    if (entries.length === 0) continue;
    lines.push(`## ${section.title}`, "");
    for (const e of entries) {
      const description = effectiveDescription(e, "").text;
      lines.push(
        `- [${md(e.name)}](${input.origin}${e.path})${description ? `: ${oneLine(description)}` : ""}`,
      );
    }
    if (more) lines.push(`- Alle weiteren Artikel: ${input.origin}/sitemap.xml`);
    lines.push("");
  }
  return `${lines.join("\n").trimEnd()}\n`;
}
