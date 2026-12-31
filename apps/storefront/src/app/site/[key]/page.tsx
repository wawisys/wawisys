import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { activeCampaigns, homeSections, withTenant } from "@wawisys/db";
import { OfferBanner } from "@/components/home/offer-banner";
import { JsonLd } from "@/components/json-ld";
import { db } from "@/lib/db";
import { alternates, getFront, shopBase, shopOrigin } from "@/lib/front";
import { shopMember } from "@/lib/portal";
import { SectionList } from "@/sections/section-list";
import { SeoFaq } from "@/components/seo-faq";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ key: string }>;
}): Promise<Metadata> {
  const front = await getFront((await params).key);
  const title = front?.seo.seoTitle.trim();
  // Eigener Titel der Startseite (SEO-Bereich); die Beschreibung setzt das Layout
  return { ...(title ? { title: { absolute: title } } : {}), alternates: await alternates("/") };
}

export default async function ShopHome({
  params,
  searchParams,
}: {
  params: Promise<{ key: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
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
  // Wochenangebot des KI Automat (Sprint 4): bei jedem Aufruf frisch – endet das Angebot oder ist
  // die Charge leer, steht beim nächsten Aufruf wieder das normale Banner da. Seit Sprint M15 bis zu
  // zwei je Woche (MHD-Angebot und Restposten), untereinander
  const offers = await withTenant(db, front.shop.tenantId, (tx) => activeCampaigns(tx));
  return (
    <>
      {/* Abschnitte aus der Vorlage (Phase W); Abstand dazwischen aus „Abstände“ */}
      <SectionList
        sections={homeSections(theme)}
        front={front}
        base={base}
        member={member}
        listing={{ path: base || "/", params: await searchParams }}
        leadBanner={
          offers.length > 0 ? (
            <>
              {offers.map((campaign, i) => (
                <OfferBanner key={campaign.id} campaign={campaign} base={base} priority={i === 0} />
              ))}
            </>
          ) : undefined
        }
      />
      <SeoFaq faq={front.seo.faq} className="px-4 py-10" />
      <JsonLd data={organization} />
      <JsonLd data={website} />
    </>
  );
}
