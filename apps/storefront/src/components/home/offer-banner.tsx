import Link from "next/link";
import { bannerLines, offerHref } from "@wawisys/db/automat";
import type { CampaignView } from "@wawisys/db";
import { Picture } from "@/components/picture";

const SURFACE = { background: "var(--shop-surface)", color: "var(--shop-on-surface)" };

/**
 * Angebotsbanner des KI Automat (Sprint 4) – statt des ersten Banners, solange das Wochenangebot
 * läuft. HTML mit dem Preis der Rabattstufe von heute; das ganze Banner führt zur Artikelseite mit
 * vorgewähltem Angebot. Zwei Vorlagen: Foto rechts (Handy: oben) oder Foto als Hintergrund –
 * oder ein fertiges Banner aus den Medien (Sprint M16).
 * Bewusst ohne data-wws-Ankerpunkt: Zusatz-CSS der Händler soll Preise nicht verändern.
 */
export function OfferBanner({
  campaign,
  base,
  priority,
}: {
  campaign: CampaignView;
  base: string;
  priority: boolean;
}) {
  const lines = bannerLines(campaign.content);
  const picture = campaign.customImage ?? campaign.productImage;
  const href = `${base}${offerHref(campaign.content, campaign.productSlug)}`;
  const background = campaign.template === "background" && picture;
  // Zwei Angebote je Woche (Sprint M15): nur das erste ist die Hauptüberschrift der Seite
  const Title = priority ? "h1" : "h2";

  // Fertiges Banner aus den Medien (Sprint M16): so wie es ist, die Überschrift nur für Vorleser
  if (campaign.ownBanner) {
    return (
      <section data-angebotsbanner="" data-fertiges-banner="" style={SURFACE}>
        <Link href={href} className="mx-auto block max-w-6xl">
          <Title className="sr-only">
            {lines.title} – {lines.price}
            {lines.listPrice ? ` statt ${lines.listPrice}` : ""}
          </Title>
          <Picture
            image={campaign.ownBanner}
            alt={campaign.ownBanner.alt}
            sizes="(min-width: 1152px) 1152px, 100vw"
            priority={priority}
            className="h-auto w-full"
          />
        </Link>
      </section>
    );
  }

  const text = (
    <div className="flex flex-col gap-3">
      <span className="w-fit rounded-full bg-brand px-4 py-1.5 text-lg font-bold text-brand-contrast">
        {lines.badge}
      </span>
      <Title className="font-display text-3xl font-semibold leading-tight tracking-tight sm:text-5xl">
        {lines.title}
      </Title>
      <p className="flex flex-wrap items-baseline gap-x-3">
        <span className="text-4xl font-bold sm:text-5xl">{lines.price}</span>
        {lines.listPrice ? (
          <span className="text-lg line-through opacity-80">statt {lines.listPrice}</span>
        ) : null}
      </p>
      <p className="max-w-xl text-base opacity-90">{lines.note}</p>
      <span className="shop-button mt-2 inline-flex min-h-12 w-fit items-center rounded-button px-6 font-medium">
        {campaign.content.promotion ? "Zur Aktion" : "Zum Angebot"}
      </span>
    </div>
  );

  if (background) {
    return (
      <section data-angebotsbanner="" className="relative overflow-hidden" style={SURFACE}>
        <Link href={href} className="block text-white">
          <div className="absolute inset-0">
            <Picture
              image={picture}
              alt={lines.alt}
              sizes="100vw"
              priority={priority}
              className="size-full object-cover"
            />
          </div>
          {/* Abgedunkeltes Feld hinter dem Text: weiß bleibt über 4,5:1 (BANNER_SHADE) */}
          <div className="shop-hero-image relative mx-auto flex min-h-[60svh] max-w-6xl items-end px-4 py-14 md:min-h-[480px] md:items-center">
            <div className="rounded-card bg-ink/60 p-6 md:max-w-xl md:p-10">{text}</div>
          </div>
        </Link>
      </section>
    );
  }

  return (
    <section data-angebotsbanner="" style={SURFACE}>
      <Link
        href={href}
        className="mx-auto grid max-w-6xl items-center gap-6 px-4 py-10 md:grid-cols-[1.2fr_1fr] md:py-16"
      >
        <div className="order-2 md:order-1">{text}</div>
        {picture ? (
          <div className="order-1 flex justify-center md:order-2">
            <Picture
              image={picture}
              alt={lines.alt}
              sizes="(min-width: 768px) 40vw, 100vw"
              priority={priority}
              className="max-h-[40svh] w-auto object-contain md:max-h-[420px]"
            />
          </div>
        ) : null}
      </Link>
    </section>
  );
}
