import type { Metadata } from "next";
import Link from "next/link";
import { bannerColors, listMediaAssets, schema, weekCampaigns, withTenant } from "@wawisys/db";
import { Alert, Card } from "@wawisys/ui";
import { PageHeader } from "@/components/page-header";
import { campaignKey } from "@/lib/automat/banner-image";
import { db } from "@/lib/db";
import { allowed, requirePermission } from "@/lib/session";
import { bannerMedia, CampaignBlock } from "../campaign-block";
import { AutomatTabs } from "../tabs";

/*
 * KI Automat (Sprint 4) – Banner: Vorlage, eigenes Bild, fertiges Banner aus den Medien (Sprint
 * M16, auch vor dem Start), Vorschau der drei Bilder. Im Shop steht
 * das Banner als HTML mit dem Preis von heute statt des ersten Banners, solange das Angebot läuft.
 */

export const metadata: Metadata = { title: "Banner – KI Automat" };

export default async function AutomatBannerPage({
  searchParams,
}: {
  searchParams: Promise<{ neu?: string }>;
}) {
  const context = await requirePermission("automations:approve");
  // Nach „Angebot selbst anlegen“ (Sprint M18) geht es hierher – mit Hinweis zum fertigen Banner
  const created = (await searchParams).neu === "1";
  const write = allowed(context, "automations:write");
  const data = await withTenant(db, context.tenant.tenantId, async (tx) => ({
    // Seit Sprint M15 bis zu zwei je Woche: MHD-Angebot und Restposten
    campaigns: await weekCampaigns(tx),
    colors: await bannerColors(tx),
    shop: (await tx.select({ slug: schema.shops.slug }).from(schema.shops))[0] ?? null,
    assets: write ? await listMediaAssets(tx) : [],
  }));
  const { campaigns, colors, shop } = data;
  const media = bannerMedia(data.assets, context.tenant.tenantId);

  return (
    <>
      <PageHeader title="KI Automat" />
      <AutomatTabs context={context} current="banner" />
      <div className="space-y-4">
        {created ? (
          <Alert tone="success">
            Angebot angelegt und freigegeben. Lade jetzt unten ein fertiges Banner hoch – sonst
            zeigt die Startseite das Banner aus der Vorlage.
          </Alert>
        ) : null}
        <Card className="space-y-2">
          <h2 className="font-semibold">Angebotsbanner</h2>
          <p className="text-sm text-muted">
            Läuft das Wochenangebot, zeigt die Startseite dieses Banner statt des ersten Banners
            (MHD-Angebot und Restposten untereinander) – mit dem Preis der Rabattstufe von heute und
            einem Link zur Artikelseite, auf der das Angebot schon gewählt ist. Endet das Angebot
            oder ist die Charge leer, ist sofort wieder das normale Banner da. Theme und Entwürfe
            bleiben unverändert.
          </p>
        </Card>

        {campaigns.length === 0 ? (
          <Card>
            <p className="text-sm text-muted">
              Noch kein Vorschlag – das Banner entsteht mit dem nächsten Lauf (oder mit „Testlauf
              jetzt“ in der{" "}
              <Link href="/automat" className="underline">
                Übersicht
              </Link>
              ).
            </p>
          </Card>
        ) : (
          campaigns.map((campaign) => (
            <CampaignBlock
              key={campaign.id}
              campaign={campaign}
              fresh={campaignKey(campaign, colors) === campaign.renderKey}
              shopSlug={shop?.slug ?? null}
              write={write}
              media={media}
            />
          ))
        )}
      </div>
    </>
  );
}
