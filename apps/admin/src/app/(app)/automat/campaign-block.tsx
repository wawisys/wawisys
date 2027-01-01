import { formatBestBefore, type CampaignView, type listMediaAssets } from "@wawisys/db";
import {
  BANNER_FORMATS,
  BANNER_TEMPLATE_LABELS,
  bannerLines,
  type BannerFormat,
} from "@wawisys/db/automat";
import { pickWidth } from "@wawisys/media/srcset";
import { Alert, Badge, Card } from "@wawisys/ui";
import { isOwnMediaPath } from "@/lib/media-library";
import { shopUrl } from "@/lib/urls";
import { BannerImageForm, BannerTemplateForm, OwnBannerForm, type MediaChoice } from "./forms";

/* Banner eines Angebots: Vorschau, fertiges Banner, Bilder für Mail und Social, Vorlage */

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

/** Medien für „Fertiges Banner“: die neuesten mit bekannten Maßen */
export function bannerMedia(
  assets: Awaited<ReturnType<typeof listMediaAssets>>,
  tenantId: string,
): MediaChoice[] {
  return assets
    .filter(
      (a) => a.width && a.height && a.widths.length > 0 && isOwnMediaPath(tenantId, a.basePath),
    )
    .slice(0, 12)
    .map((a) => ({
      basePath: a.basePath,
      name: a.name,
      url: `/media/${a.basePath}-${pickWidth(a, 320)}.webp`,
    }));
}

export function CampaignBlock({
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
