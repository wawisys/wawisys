import {
  blocksOf,
  categoriesSection,
  heroSection,
  latestSection,
  settingsOf,
  textSection,
  uspsSection,
} from "@wawisys/db/sections";
import { Hero } from "@/components/home/hero";
import { Categories, Latest, TextBlock, Usps } from "@/components/home/sections";
import { withGroupPrices } from "@/lib/group-prices";
import { altOf, newestProducts, shopCategories, shopHref } from "./data";
import type { Renderer } from "./types";

/*
 * Die Abschnitte aus Phase G (Sprint W1): gleiche Komponenten, Einstellungen jetzt je Abschnitt.
 * Das Startseiten-Layout (Bühne, Raster, Ruhig) gilt weiter für alle.
 */

export const renderHero: Renderer<"hero"> = async (section, { front, base, member, priority }) => {
  const s = settingsOf(heroSection, section);
  const { theme } = front;
  let ctaHref: string | null = s.ctaLink ? shopHref(base, s.ctaLink) : null;
  if (!ctaHref) {
    // Ohne Ziel: zu allen Artikeln – nur, wenn es schon welche gibt
    const products = await newestProducts(front.shop.tenantId, member, 8);
    ctaHref = products.length > 0 ? `${base}/alle` : null;
  }
  return (
    <Hero
      theme={{ ...theme, heroText: s.text, heroCta: s.cta, heroImage: s.image }}
      layout={theme.homeLayout}
      title={s.title || front.shop.name}
      badge={s.badge}
      ctaHref={ctaHref}
      priority={priority}
      imageAlt={await altOf(front.shop.tenantId, s.image)}
    />
  );
};

export const renderUsps: Renderer<"usps"> = async (section) => {
  const usps = blocksOf(uspsSection, section, "usp")
    .map((b) => b.settings.text.trim())
    .filter(Boolean);
  return usps.length > 0 ? <Usps usps={usps} /> : null;
};

export const renderCategories: Renderer<"categories"> = async (
  section,
  { front, base, member, priority },
) => {
  const categories = await shopCategories(front.shop.tenantId, member);
  if (categories.length === 0) return null;
  return (
    <Categories
      title={settingsOf(categoriesSection, section).title}
      categories={categories}
      layout={front.theme.homeLayout}
      base={base}
      eager={priority ? 2 : 0}
    />
  );
};

export const renderLatest: Renderer<"latest"> = async (
  section,
  { front, base, member, priority },
) => {
  const s = settingsOf(latestSection, section);
  const products = await withGroupPrices(
    front,
    await newestProducts(front.shop.tenantId, member, s.count),
  );
  if (products.length === 0) {
    return (
      <p className="py-16 text-center text-muted">
        Hier entsteht gerade unser Sortiment – schau bald wieder vorbei.
      </p>
    );
  }
  return (
    <Latest
      title={s.title}
      link={{ href: `${base}/alle`, label: "Alle Artikel" }}
      products={products}
      layout={front.theme.homeLayout}
      base={base}
      eager={priority ? 2 : 0}
    />
  );
};

export const renderText: Renderer<"text"> = async (section, { front, base }) => {
  const s = settingsOf(textSection, section);
  if (s.text.trim() === "") return null;
  return <TextBlock block={s} layout={front.theme.homeLayout} base={base} />;
};
