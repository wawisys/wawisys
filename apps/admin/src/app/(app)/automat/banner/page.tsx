import type { Metadata } from "next";
import Link from "next/link";
import {
  bannerColors,
  formatBestBefore,
  listMediaAssets,
  schema,
  weekCampaigns,
  withTenant,
  type CampaignView,
} from "@wawisys/db";
import { pickWidth } from "@wawisys/media/srcset";
import {
  BANNER_FORMATS,
  BANNER_TEMPLATE_LABELS,
  bannerLines,
  type BannerFormat,
} from "@wawisys/db/automat";
import { Alert, Badge, Card } from "@wawisys/ui";
import { PageHeader } from "@/components/page-header";
import { campaignKey } from "@/lib/automat/banner-image";
import { db } from "@/lib/db";
import { allowed, requirePermission } from "@/lib/session";
import { shopUrl } from "@/lib/urls";
import { isOwnMediaPath } from "@/lib/media-library";
import { BannerImageForm, BannerTemplateForm, OwnBannerForm, type MediaChoice } from "../forms";
import { AutomatTabs } from "../tabs";

/*
 * KI Automat (Sprint 4) – Banner: Vorlage, eigenes Bild, fertiges Banner aus den Medien (Sprint
 * M16, auch vor dem Start), Vorschau der drei Bilder. Im Shop steht
 * das Banner als HTML mit dem Preis von heute statt des ersten Banners, solange das Angebot läuft.
 */

export const metadata: Metadata = { title: "Banner – KI Automat" };

const FORMATS = Object.keys(BANNER_FORMATS) as BannerFormat[];

const dateTime = (d: Date) =>
  new Intl.DateTimeFormat("de-DE", {
    timeZone: "Europe/Berlin",
    weekday: "short",
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).format(d);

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
  // Medien für „Fertiges Banner“: die neuesten mit bekannten Maßen
  const media: MediaChoice[] = data.assets
    .filter(
      (a) =>
        a.width &&
        a.height &&
        a.widths.length > 0 &&
        isOwnMediaPath(context.tenant.tenantId, a.basePath),
    )
    .slice(0, 12)
    .map((a) => ({
      basePath: a.basePath,
      name: a.name,
      url: `/media/${a.basePath}-${pickWidth(a, 320)}.webp`,
    }));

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

function CampaignBlock({
  campaign,
  fresh,
  shopSlug,
  write,
  media,
}: {
  campaign: CampaignView;
  fresh: boolean;
  shopSlug: string | null;
  write: boolean;
  media: MediaChoice[];
}) {
  const lines = bannerLines(campaign.content);
  return (
    <section
      id={`banner-${campaign.runId}`}
      className="scroll-mt-20 space-y-4"
      data-banner-kind={campaign.kind}
    >
      <Card className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-semibold">
            {campaign.kind === "remnant"
              ? "Restposten"
              : campaign.kind === "sale"
                ? campaign.content.promotion
                  ? "Rabattaktion"
                  : "Befristeter Rabatt"
                : "MHD-Angebot"}
            : {campaign.content.productTitle}
          </h2>
          {campaign.live ? (
            <Badge tone="brand">Im Shop sichtbar</Badge>
          ) : campaign.runStatus === "ended" || campaign.runStatus === "stopped" ? (
            <Badge>Vorbei</Badge>
          ) : (
            <Badge tone="warning">Noch nicht live</Badge>
          )}
        </div>
        <p className="text-sm">
          <span className="font-medium">{lines.title}</span> · {lines.price}
          {lines.listPrice ? ` statt ${lines.listPrice}` : ""} · {lines.note}
        </p>
        <p className="text-sm text-muted" data-banner-termin="">
          Lauf {campaign.periodKey}
          {campaign.liveAt ? ` · live ab ${dateTime(campaign.liveAt)}` : ""} · bis{" "}
          {formatBestBefore(campaign.endsOn)}
        </p>
        <p className="text-sm text-muted">
          {campaign.ownBanner
            ? `Fertiges Banner aus den Medien. Alternativtext: „${campaign.ownBanner.alt}“`
            : `Vorlage „${BANNER_TEMPLATE_LABELS[campaign.template]}“, Foto: ${campaign.customImage ? "eigenes Bild" : "erstes Produktbild"}. Alternativtext: „${lines.alt}“`}
        </p>
        {campaign.live && shopSlug ? (
          <a
            href={shopUrl(shopSlug)}
            target="_blank"
            rel="noreferrer"
            className="inline-flex min-h-11 items-center text-sm text-brand underline"
          >
            Startseite im Shop ansehen
          </a>
        ) : null}
      </Card>

      {/* Fertiges Banner gleich unter dem Angebot (Sprint M17) – Ziel der Links aus der Übersicht */}
      <Card>
        {write ? (
          <OwnBannerForm
            campaignId={campaign.id}
            current={campaign.ownBanner ? { alt: campaign.ownBanner.alt } : null}
            media={media}
          />
        ) : (
          <p className="text-sm text-muted">
            Ein fertiges Banner hochladen sowie Vorlage und Bild ändern kann, wer den KI Automat
            einrichten darf (z. B. der Inhaber).
          </p>
        )}
      </Card>

      <Card className="space-y-3">
        <h2 className="font-semibold">Bilder für Mail und Social</h2>
        {campaign.renderError ? <Alert tone="danger">{campaign.renderError}</Alert> : null}
        {!fresh ? (
          <p className="text-sm text-muted">
            Die Bilder werden neu erzeugt (spätestens in einer Stunde, sofort nach einer Änderung
            hier).
          </p>
        ) : null}
        <div className="grid gap-4 md:grid-cols-3">
          {FORMATS.map((format) => {
            const file = campaign.images?.[format];
            const { width, height, label } = BANNER_FORMATS[format];
            return (
              <figure key={format} className="space-y-1">
                {file ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={`/media/${file.webp}`}
                    alt={`${label}: ${lines.alt}`}
                    width={width}
                    height={height}
                    loading="lazy"
                    className="h-auto w-full rounded-control border border-border"
                  />
                ) : (
                  <div
                    className="grid w-full place-items-center rounded-control border border-dashed border-border text-sm text-muted"
                    style={{ aspectRatio: `${width} / ${height}` }}
                  >
                    Noch kein Bild
                  </div>
                )}
                <figcaption className="flex flex-wrap items-center justify-between gap-2 text-sm">
                  <span>
                    {label} ({width} × {height})
                  </span>
                  {file ? (
                    <a
                      href={`/media/${file.jpg}`}
                      download
                      className="inline-flex min-h-11 items-center text-brand underline"
                    >
                      JPG laden
                    </a>
                  ) : null}
                </figcaption>
              </figure>
            );
          })}
        </div>
      </Card>

      {write && !campaign.ownBanner ? (
        <Card className="grid gap-6 md:grid-cols-2">
          <BannerTemplateForm campaignId={campaign.id} template={campaign.template} />
          <BannerImageForm campaignId={campaign.id} custom={!!campaign.customImage} />
        </Card>
      ) : null}
    </section>
  );
}
