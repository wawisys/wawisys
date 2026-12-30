import Link from "next/link";
import type { HomeLayout, ShopTheme } from "@wawisys/db/theme";
import { Picture } from "@/components/picture";

const SURFACE = { background: "var(--shop-surface)", color: "var(--shop-on-surface)" };

/**
 * Banner der Startseite in drei Layouts (Phase G): Bühne – Bild über die volle Breite mit Text
 * darauf; Raster – dieselbe Idee, aber flach; Ruhig – Text zentriert auf der Fläche, das Bild
 * darunter in einer Karte. Ohne Bild immer eine Farbfläche.
 */
export function Hero({
  theme,
  layout,
  title,
  badge = "",
  ctaHref,
  priority,
  imageAlt = "",
}: {
  theme: ShopTheme;
  layout: HomeLayout;
  title: string;
  /** Runder Aufkleber (Phase W, „Burst“); leer = keiner */
  badge?: string;
  /** null = kein Knopf (noch keine Artikel) */
  ctaHref: string | null;
  priority: boolean;
  /** Alt-Text aus der Medienbibliothek; leer = Bild schmückt nur */
  imageAlt?: string;
}) {
  const cta = ctaHref ? (
    <Link
      href={ctaHref}
      data-wws="banner-knopf"
      className="shop-button mt-6 inline-flex min-h-12 w-fit items-center rounded-button px-6 font-medium hover:opacity-90"
    >
      {theme.heroCta}
    </Link>
  ) : null;

  const sticker = badge.trim() ? (
    <span
      data-wws="badge"
      className="absolute right-4 top-4 z-10 grid size-24 rotate-12 place-items-center rounded-full bg-brand p-3 text-center font-display text-base font-bold leading-tight text-brand-contrast shadow-lg md:right-10 md:top-10 md:size-32 md:text-xl"
    >
      {badge}
    </span>
  ) : null;

  if (layout === "ruhig") {
    return (
      <section data-wws="banner" className="relative" style={SURFACE}>
        {sticker}
        <div className="mx-auto flex max-w-3xl flex-col items-center px-4 py-20 text-center md:py-28">
          <h1
            data-wws="banner-titel"
            className="font-display text-4xl font-semibold leading-tight tracking-tight sm:text-6xl"
          >
            {title}
          </h1>
          {theme.heroText ? (
            <p data-wws="banner-text" className="mt-4 max-w-xl text-lg opacity-90">
              {theme.heroText}
            </p>
          ) : null}
          {cta}
        </div>
        {theme.heroImage ? (
          <div className="mx-auto max-w-5xl px-4 pb-12">
            <div className="shop-card aspect-[16/9] overflow-hidden rounded-card md:aspect-[21/9]">
              <Picture
                image={theme.heroImage}
                alt={imageAlt}
                sizes="(min-width: 1024px) 1024px, 100vw"
                priority={priority}
                className="size-full object-cover"
              />
            </div>
          </div>
        ) : null}
      </section>
    );
  }

  const flat = layout === "raster";
  const overlay = theme.advanced.hero.overlay;
  const height = theme.heroImage
    ? flat
      ? "min-h-[32svh] text-white md:min-h-[300px]"
      : "min-h-[60svh] text-white md:min-h-[480px]"
    : flat
      ? "md:py-14"
      : "md:py-24";
  return (
    <section data-wws="banner" className="relative overflow-hidden" style={SURFACE}>
      {sticker}
      {theme.heroImage ? (
        <div className="absolute inset-0">
          <Picture
            image={theme.heroImage}
            alt={imageAlt}
            sizes="100vw"
            priority={priority}
            className="size-full object-cover"
          />
          {overlay === null ? (
            <div className="absolute inset-0 bg-gradient-to-t from-ink/60 via-ink/20 to-transparent" />
          ) : (
            // Theme v3: gleichmäßige Abdunklung in % statt Verlauf
            <div className="absolute inset-0 bg-ink" style={{ opacity: overlay / 100 }} />
          )}
        </div>
      ) : null}
      <div
        className={`shop-hero-content relative mx-auto flex max-w-6xl flex-col justify-end px-4 ${flat ? "py-10" : "py-14"} ${height} ${theme.heroImage ? "shop-hero-image" : ""}`}
      >
        <h1
          data-wws="banner-titel"
          className={`max-w-2xl font-display font-semibold leading-tight tracking-tight ${flat ? "text-3xl sm:text-4xl" : "text-4xl sm:text-5xl"}`}
        >
          {title}
        </h1>
        {theme.heroText ? (
          <p data-wws="banner-text" className="mt-3 max-w-xl text-lg opacity-90">
            {theme.heroText}
          </p>
        ) : null}
        {cta}
      </div>
    </section>
  );
}
