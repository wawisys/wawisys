import { offerContentFor, schema, weekCompanions, type CampaignView, type Tx } from "@wawisys/db";
import { renderNewsletterMail, type NewsletterMail } from "../newsletter-render";
import { shopUrl } from "../urls";

/*
 * Angebotsmail (KI Automat Sprint 5): derselbe Inhalt für Vorschau, Testmail und Versand – Preis
 * der Rabattstufe von heute, Bild aus dem Social-Format des Banners, Fußzeile mit Impressum.
 */

export const offerContent = offerContentFor;

/** Fertige Mail (HTML + Text) für die Vorschau oder eine Testmail; abmelden zeigt auf … */
export async function offerMailPreview(
  tx: Tx,
  campaign: CampaignView,
): Promise<(NewsletterMail & { shopName: string; replyTo: string | null }) | null> {
  const shop = (await tx.select().from(schema.shops).limit(1))[0];
  if (!shop) return null;
  const company = (await tx.select().from(schema.companyProfiles).limit(1))[0] ?? null;
  const mail = renderNewsletterMail({
    shop: { name: shop.name, url: shopUrl(shop.slug) },
    company,
    // Alle laufenden Angebote der Woche in einer Mail (Sprint M15)
    campaign: offerContent(campaign, await weekCompanions(tx, campaign)),
    unsubscribeUrl: null,
  });
  return { ...mail, shopName: shop.name, replyTo: company?.email ?? null };
}
