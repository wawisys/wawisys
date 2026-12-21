import { desc, eq } from "drizzle-orm";
import type { Tx } from "../client.js";
import { contentPages, newsletterCampaigns, shops, themeVersions } from "../schema/index.js";

/*
 * Medienverwaltung (Phase W): Wo wird ein hochgeladenes Bild verwendet? Die Bilder der Firma liegen
 * ohne eigene Tabelle im Speicher (`tenants/<id>/theme/…`, `…/content/…`); verwiesen wird auf sie
 * über ihren Pfad im Design (veröffentlicht, Entwurf, Versionen), in Seiten und Blogbeiträgen
 * (Text und Titelbild) und in Newslettern (verschickte Mails zeigen sie weiter). Gesucht wird der
 * Pfad als Text – so zählt jede Stelle, auch künftige Felder im Design.
 */

export interface MediaUse {
  /** Wo, für Menschen: „Shop (veröffentlicht)“, „Seite „Über uns““ … */
  label: string;
  /** Wohin der Admin verlinkt, falls es eine Seite dafür gibt */
  href: string | null;
}

interface Source {
  text: string;
  use: MediaUse;
}

async function sources(tx: Tx, shopId: string): Promise<Source[]> {
  const [shop] = await tx
    .select({ live: shops.themeSettings, draft: shops.themeDraft })
    .from(shops)
    .where(eq(shops.id, shopId));
  const versions = await tx
    .select({ theme: themeVersions.theme, publishedAt: themeVersions.publishedAt })
    .from(themeVersions)
    .where(eq(themeVersions.shopId, shopId))
    .orderBy(desc(themeVersions.publishedAt));
  const pages = await tx
    .select({
      id: contentPages.id,
      kind: contentPages.kind,
      title: contentPages.title,
      body: contentPages.body,
      excerpt: contentPages.excerpt,
      coverPath: contentPages.coverPath,
    })
    .from(contentPages);
  const campaigns = await tx
    .select({
      id: newsletterCampaigns.id,
      subject: newsletterCampaigns.subject,
      body: newsletterCampaigns.body,
      ctaHref: newsletterCampaigns.ctaHref,
    })
    .from(newsletterCampaigns);

  const design = "/einstellungen/shop";
  const result: Source[] = [];
  if (shop?.live) {
    result.push({
      text: JSON.stringify(shop.live),
      use: { label: "Shop (veröffentlicht)", href: design },
    });
  }
  if (shop?.draft) {
    result.push({ text: JSON.stringify(shop.draft), use: { label: "Entwurf", href: design } });
  }
  for (const v of versions) {
    result.push({
      text: JSON.stringify(v.theme),
      use: {
        label: `Frühere Version vom ${v.publishedAt.toLocaleDateString("de-DE", { timeZone: "Europe/Berlin" })}`,
        href: design,
      },
    });
  }
  for (const p of pages) {
    result.push({
      text: [p.body, p.excerpt, p.coverPath ?? ""].join("\n"),
      use: {
        label: `${p.kind === "post" ? "Beitrag" : "Seite"} „${p.title}“`,
        href: `/inhalte/${p.id}`,
      },
    });
  }
  for (const c of campaigns) {
    result.push({
      text: [c.body, c.ctaHref].join("\n"),
      use: {
        label: `Newsletter „${c.subject || "ohne Betreff"}“`,
        href: `/kunden/newsletter/versand/${c.id}`,
      },
    });
  }
  return result;
}

/**
 * Verwendungen je Bild. `basePaths` sind die Pfade ohne Breite und Endung
 * (`tenants/<id>/theme/<hex>`); ein Bild ohne Eintrag wird nirgends verwendet.
 * Der Pfad wird mit dem folgenden „-“ gesucht, damit `…/ab12` nicht in `…/ab123` passt.
 */
export async function mediaUsage(
  tx: Tx,
  shopId: string,
  basePaths: readonly string[],
): Promise<Map<string, MediaUse[]>> {
  const usage = new Map<string, MediaUse[]>();
  if (basePaths.length === 0) return usage;
  const all = await sources(tx, shopId);
  for (const basePath of basePaths) {
    const needles = [`${basePath}-`, `${basePath}"`];
    const uses = all.filter((s) => needles.some((n) => s.text.includes(n))).map((s) => s.use);
    if (uses.length > 0) usage.set(basePath, uses);
  }
  return usage;
}
