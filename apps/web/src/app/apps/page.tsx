import type { Metadata } from "next";
import { APPS } from "@wawisys/apps";
import { AppBrowser } from "@wawisys/apps/browser";
import { Footer } from "@/components/landing/closing";
import { Header } from "@/components/landing/header";
import { APP_URL } from "@/lib/site";

export const metadata: Metadata = {
  title: "Apps",
  description:
    "Apps für wawisys: Umzug aus Shopify, WooCommerce, Shopware, plentyONE, weclapp und Billbee, Claude, Zahlung, Versand und mehr. Jede App bekommt nur die Rechte, die du freigibst.",
  alternates: { canonical: "/apps" },
};

export default function AppsPage() {
  return (
    <>
      <Header />
      <main className="mx-auto max-w-6xl px-4 py-12">
        <h1 className="mb-3 text-[clamp(2rem,4vw,2.75rem)] font-semibold tracking-tight">
          Apps für deinen Shop und deine Warenwirtschaft
        </h1>
        <p className="mb-8 max-w-2xl text-lg text-muted">
          Erweitere wawisys um Umzug, Zahlung, Versand und mehr. Jede App bekommt nur die Rechte,
          die du beim Installieren freigibst.
        </p>
        <AppBrowser apps={APPS} developerHref={`${APP_URL}/api/v1/openapi.json`} />
      </main>
      <Footer />
    </>
  );
}
