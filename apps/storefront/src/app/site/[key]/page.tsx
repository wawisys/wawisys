import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { listStorefrontCategories, listStorefrontProducts, withTenant } from "@wawisys/db";
import { Hero } from "@/components/home/hero";
import { Categories, Latest, TextBlock, Usps } from "@/components/home/sections";
import { JsonLd } from "@/components/json-ld";
import { db } from "@/lib/db";
import { alternates, getFront, shopBase, shopOrigin } from "@/lib/front";
import { shopMember } from "@/lib/portal";

export async function generateMetadata(): Promise<Metadata> {
  return { alternates: await alternates("/") };
}

export default async function ShopHome({ params }: { params: Promise<{ key: string }> }) {
  const front = await getFront((await params).key);
  if (!front) notFound();
  const base = await shopBase();
  const origin = await shopOrigin();
  const { theme } = front;
  const company = front.company;
  // Firma und Website für Suchmaschinen (Knowledge Panel, Name in den Treffern)
  const organization = {
    "@context": "https://schema.org",
    "@type": "Organization",
    name: company?.legalName || front.shop.name,
    url: `${origin}/`,
    ...(company?.logoPath ? { logo: `${origin}/media/${company.logoPath}` } : {}),
    ...(company?.email ? { email: company.email } : {}),
    ...(company?.phone ? { telephone: company.phone } : {}),
    ...(company?.street && company.postalCode && company.city
      ? {
          address: {
            "@type": "PostalAddress",
            streetAddress: company.street,
            postalCode: company.postalCode,
            addressLocality: company.city,
            addressCountry: company.country ?? "DE",
          },
        }
      : {}),
  };
  const website = {
    "@context": "https://schema.org",
    "@type": "WebSite",
    name: front.shop.name,
    url: `${origin}/`,
  };
  // Mitglied (S8): auch Kategorien und Artikel „nur für Mitglieder“
  const member = Boolean(await shopMember(front));
  const { categories, latest } = await withTenant(db, front.shop.tenantId, async (tx) => ({
    categories: await listStorefrontCategories(tx, member),
    latest: await listStorefrontProducts(tx, { sort: "neu", limit: 8, member }),
  }));
  const title = theme.heroTitle || front.shop.name;
  const layout = theme.homeLayout;
  const visible = theme.sections.filter(
    (s) =>
      s.visible &&
      (s.id !== "usps" || theme.usps.length > 0) &&
      (s.id !== "categories" || categories.length > 0) &&
      (s.id !== "text" || theme.textBlock.text.trim() !== ""),
  );
  // Größtes Bild im ersten Blick (LCP): der erste sichtbare Abschnitt mit Bildern lädt sofort
  const lead = visible.find(
    (s) =>
      (s.id === "hero" && theme.heroImage) ||
      (s.id === "categories" && categories.some((c) => c.cover)) ||
      (s.id === "latest" && latest.length > 0),
  )?.id;

  const blocks = visible.map((section) => {
    switch (section.id) {
      case "hero":
        return {
          id: section.id,
          wide: true,
          node: (
            <Hero
              theme={theme}
              layout={layout}
              title={title}
              ctaHref={latest.length > 0 ? `${base}/alle` : null}
              priority={lead === "hero"}
            />
          ),
        };
      case "usps":
        return { id: section.id, wide: true, node: <Usps usps={theme.usps} /> };
      case "categories":
        return {
          id: section.id,
          wide: false,
          node: (
            <Categories
              categories={categories}
              layout={layout}
              base={base}
              eager={lead === "categories" ? 2 : 0}
            />
          ),
        };
      case "latest":
        return {
          id: section.id,
          wide: false,
          node:
            latest.length > 0 ? (
              <Latest
                products={latest}
                layout={layout}
                base={base}
                eager={lead === "latest" ? 2 : 0}
              />
            ) : (
              <p className="py-16 text-center text-muted">
                Hier entsteht gerade unser Sortiment – schau bald wieder vorbei.
              </p>
            ),
        };
      case "text":
        return {
          id: section.id,
          wide: false,
          node: <TextBlock block={theme.textBlock} layout={layout} />,
        };
    }
  });

  return (
    <>
      {/* Abschnitte in der Reihenfolge aus dem Design; Abstand dazwischen aus „Abstände“ */}
      {blocks.map((block, i) => {
        // Kein Abstand zwischen zwei breiten Abschnitten (Banner + Vorteile-Leiste gehören zusammen);
        // ein schmaler Abschnitt ganz oben bekommt etwas weniger
        const marginTop =
          i === 0
            ? block.wide
              ? undefined
              : "calc(var(--shop-gap) * 0.7)"
            : block.wide && blocks[i - 1]?.wide
              ? undefined
              : "var(--shop-gap)";
        return (
          <div
            key={block.id}
            className={block.wide ? undefined : "mx-auto max-w-6xl px-4"}
            style={marginTop ? { marginTop } : undefined}
          >
            {block.node}
          </div>
        );
      })}
      <JsonLd data={organization} />
      <JsonLd data={website} />
    </>
  );
}
