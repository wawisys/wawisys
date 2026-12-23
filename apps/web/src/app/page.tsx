import { Claude } from "@/components/landing/claude";
import {
  AppsTeaser,
  ClosingCta,
  Faq,
  Footer,
  Germany,
  OpenSource,
} from "@/components/landing/closing";
import { Everyday } from "@/components/landing/everyday";
import { Features } from "@/components/landing/features";
import { Header } from "@/components/landing/header";
import { Hero } from "@/components/landing/hero";
import { HowItWorks } from "@/components/landing/how-it-works";
import { Migration } from "@/components/landing/migration";
import { Pricing } from "@/components/landing/pricing";
import { MobileCta } from "@/components/landing/mobile-cta";
import { Sources } from "@/components/landing/sources";
import { PLANS } from "@/lib/pricing";
import { FAQ, LINKS, SITE_URL } from "@/lib/site";

// Firma, Software mit den Tarifen (Monatspreise, netto) und häufige Fragen für Suchmaschinen
const JSON_LD = [
  {
    "@context": "https://schema.org",
    "@type": "Organization",
    name: "wawisys",
    url: SITE_URL,
    logo: `${SITE_URL}/icon.svg`,
    email: "hello@wawisys.com",
    sameAs: [LINKS.github],
  },
  {
    "@context": "https://schema.org",
    "@type": "SoftwareApplication",
    name: "wawisys",
    url: SITE_URL,
    applicationCategory: "BusinessApplication",
    operatingSystem: "Web",
    inLanguage: "de",
    license: "https://www.gnu.org/licenses/agpl-3.0.html",
    codeRepository: LINKS.github,
    description:
      "Warenwirtschaft und Online-Shop für kleine Händler: Artikel, Bestand und Bestellungen in einer App.",
    offers: PLANS.map((plan) => ({
      "@type": "Offer",
      name: plan.name,
      description: plan.tagline,
      price: (plan.monthlyCents / 100).toFixed(2),
      priceCurrency: "EUR",
      url: `${SITE_URL}/#preise`,
      priceSpecification: {
        "@type": "UnitPriceSpecification",
        price: (plan.monthlyCents / 100).toFixed(2),
        priceCurrency: "EUR",
        unitCode: "MON",
        valueAddedTaxIncluded: false,
      },
    })),
  },
  {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: FAQ.map((item) => ({
      "@type": "Question",
      name: item.q,
      acceptedAnswer: { "@type": "Answer", text: item.a },
    })),
  },
];

export default function Home() {
  return (
    <>
      <Header />
      <main>
        <Hero />
        <Sources />
        <HowItWorks />
        <Claude />
        <Everyday />
        <Features />
        <Migration />
        <OpenSource />
        <AppsTeaser />
        <Germany />
        <Pricing />
        <Faq />
      </main>
      <ClosingCta />
      <Footer />
      <MobileCta />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(JSON_LD).replace(/</g, "\\u003c") }}
      />
    </>
  );
}
