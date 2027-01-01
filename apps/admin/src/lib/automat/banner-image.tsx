import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { ImageResponse } from "next/og";
import {
  BANNER_FORMATS,
  BANNER_SHADE,
  bannerKey,
  bannerLines,
  bannerTitleSize,
  type BannerContent,
  type BannerFormat,
  type BannerTemplate,
} from "@wawisys/db/automat";
import { contrastRatio, readableOn } from "@wawisys/db/theme";
import type { CampaignView } from "@wawisys/db";

/*
 * Angebotsbild aus Vorlage (KI Automat Sprint 4) – für Mail und Social; im Shop ist das Banner
 * HTML mit dem Preis von heute. Gerendert mit next/og (Satori), Schrift Liberation Sans aus
 * assets/pdf (liegt schon im Image). Farben aus dem veröffentlichten Theme; Text auf Flächen
 * mit mindestens 4,5:1, auf dem Foto auf abgedunkeltem Feld.
 */

const FONTS = path.join(process.cwd(), "assets", "pdf");
let fonts: Promise<{ regular: Buffer; bold: Buffer }> | null = null;
function loadFonts() {
  fonts ??= Promise.all([
    readFile(path.join(FONTS, "LiberationSans-Regular.ttf")),
    readFile(path.join(FONTS, "LiberationSans-Bold.ttf")),
  ]).then(([regular, bold]) => ({ regular, bold }));
  return fonts;
}

export interface BannerColors {
  brand: string;
  surface: string;
  shopName: string;
}

/** Textfarbe auf einer Fläche, Preisfarbe nur, wenn sie dort lesbar ist */
function palette(colors: BannerColors, template: BannerTemplate) {
  // Auf dem abgedunkelten Feld (BANNER_SHADE) immer weiß
  const onShade = "white";
  if (template === "background") {
    return { text: onShade, price: onShade, muted: onShade };
  }
  const text = readableOn(colors.surface);
  const price = contrastRatio(colors.brand, colors.surface) >= 4.5 ? colors.brand : text;
  return { text, price, muted: text };
}

const SIZES: Record<BannerFormat, { title: number; price: number; note: number; pad: number }> = {
  banner: { title: 84, price: 104, note: 34, pad: 96 },
  portrait: { title: 76, price: 96, note: 34, pad: 72 },
  social: { title: 56, price: 68, note: 24, pad: 56 },
};

function Text({
  content,
  colors,
  template,
  format,
}: {
  content: BannerContent;
  colors: BannerColors;
  template: BannerTemplate;
  format: BannerFormat;
}) {
  const lines = bannerLines(content);
  const size = SIZES[format];
  const pal = palette(colors, template);
  const badgeText = readableOn(colors.brand);
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: size.note * 0.6 }}>
      <div style={{ display: "flex" }}>
        <div
          style={{
            display: "flex",
            background: colors.brand,
            color: badgeText,
            fontSize: size.note * 1.2,
            fontWeight: 700,
            padding: `${size.note * 0.3}px ${size.note * 0.7}px`,
            borderRadius: 999,
          }}
        >
          {lines.badge}
        </div>
      </div>
      <div
        style={{
          display: "flex",
          color: pal.text,
          fontSize: bannerTitleSize(lines.title, size.title),
          fontWeight: 700,
          lineHeight: 1.1,
        }}
      >
        {lines.title}
      </div>
      <div style={{ display: "flex", alignItems: "baseline", gap: size.note * 0.8 }}>
        <div style={{ display: "flex", color: pal.price, fontSize: size.price, fontWeight: 700 }}>
          {lines.price}
        </div>
        {lines.listPrice ? (
          <div
            style={{
              display: "flex",
              color: pal.muted,
              fontSize: size.note * 1.3,
              textDecoration: "line-through",
            }}
          >
            {`statt ${lines.listPrice}`}
          </div>
        ) : null}
      </div>
      <div style={{ display: "flex", color: pal.muted, fontSize: size.note, lineHeight: 1.3 }}>
        {lines.note}
      </div>
      {colors.shopName ? (
        <div style={{ display: "flex", color: pal.muted, fontSize: size.note * 0.8 }}>
          {colors.shopName}
        </div>
      ) : null}
    </div>
  );
}

function Banner({
  content,
  colors,
  template,
  format,
  photo,
}: {
  content: BannerContent;
  colors: BannerColors;
  template: BannerTemplate;
  format: BannerFormat;
  photo: string | null;
}) {
  const { width, height } = BANNER_FORMATS[format];
  const size = SIZES[format];
  const text = <Text content={content} colors={colors} template={template} format={format} />;
  const portrait = format === "portrait";

  if (template === "background") {
    return (
      <div
        style={{
          display: "flex",
          width,
          height,
          position: "relative",
          background: colors.surface,
          fontFamily: "Sans",
        }}
      >
        {photo ? (
          // Bild füllt die Fläche, wird beschnitten, nie verzerrt
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={photo}
            width={width}
            height={height}
            style={{ position: "absolute", inset: 0, objectFit: "cover" }}
            alt=""
          />
        ) : null}
        <div
          style={{
            display: "flex",
            position: "absolute",
            left: 0,
            bottom: 0,
            top: portrait ? height * 0.45 : 0,
            width: portrait ? width : width * 0.6,
            background: `rgba(0, 0, 0, ${BANNER_SHADE})`,
            padding: size.pad,
            alignItems: portrait ? "flex-start" : "center",
          }}
        >
          {text}
        </div>
      </div>
    );
  }

  // Foto rechts (Handy: oben), ganz sichtbar auf der Fläche
  return (
    <div
      style={{
        display: "flex",
        flexDirection: portrait ? "column-reverse" : "row",
        width,
        height,
        background: colors.surface,
        fontFamily: "Sans",
      }}
    >
      <div
        style={{
          display: "flex",
          flex: portrait ? "0 0 45%" : "0 0 56%",
          padding: size.pad,
          alignItems: "center",
        }}
      >
        {text}
      </div>
      <div
        style={{
          display: "flex",
          flex: 1,
          alignItems: "center",
          justifyContent: "center",
          padding: size.pad / 2,
        }}
      >
        {photo ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={photo}
            width={portrait ? width - size.pad : width * 0.44 - size.pad}
            height={portrait ? height * 0.55 - size.pad : height - size.pad}
            style={{ objectFit: "contain" }}
            alt=""
          />
        ) : null}
      </div>
    </div>
  );
}

/** Ein Format als PNG */
export async function renderBannerPng(
  format: BannerFormat,
  input: {
    content: BannerContent;
    colors: BannerColors;
    template: BannerTemplate;
    photo: Buffer | null;
  },
): Promise<Buffer> {
  const { regular, bold } = await loadFonts();
  const { width, height } = BANNER_FORMATS[format];
  const photo = input.photo ? `data:image/jpeg;base64,${input.photo.toString("base64")}` : null;
  const response = new ImageResponse(
    <Banner
      content={input.content}
      colors={input.colors}
      template={input.template}
      format={format}
      photo={photo}
    />,
    {
      width,
      height,
      fonts: [
        { name: "Sans", data: regular, weight: 400, style: "normal" },
        { name: "Sans", data: bold, weight: 700, style: "normal" },
      ],
    },
  );
  return Buffer.from(await response.arrayBuffer());
}

/** Stand der Bilder einer Kampagne (wie in der Datenbank) */
export function campaignKey(campaign: CampaignView, colors: BannerColors): string {
  if (campaign.ownBanner) return `own:${campaign.ownBanner.basePath}:${colors.surface}`;
  const picture = campaign.customImage ?? campaign.productImage;
  return bannerKey(campaign.content, campaign.template, picture?.basePath ?? null, colors);
}

/** Dateiname je Stand: neue URL bei jeder Änderung, nichts Veraltetes aus dem Cache */
export function renderBasePath(tenantDir: string, campaignId: string, key: string, format: string) {
  const hash = createHash("sha256").update(key).digest("hex").slice(0, 12);
  return path.posix.join(tenantDir, "campaigns", campaignId, `${format}-${hash}`);
}
