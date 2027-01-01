import type { Metadata } from "next";
import Link from "next/link";
import { notFound, permanentRedirect } from "next/navigation";
import { formatPrice } from "@wawisys/db/catalog";
import { contentPath } from "@wawisys/db/content";
import { imprintLines, LEGAL_PAGES, WITHDRAW_PATH } from "@wawisys/db/legal";
import { SHIPPING_COUNTRIES } from "@wawisys/db/shipping";
import { ContentPageView, contentPageMetadata, loadContentPage } from "@/components/content-page";
import { LegalText } from "@/components/legal-text";
import { getFront, shopBase, type Front } from "@/lib/front";
import { paymentMethods } from "@/lib/payment";
import { redirectOrNotFound } from "@/lib/redirects";

/*
 * Alles, was keine eigene Route hat: Rechtsseiten (/impressum, /agb, /widerruf, /datenschutz,
 * /versand-zahlung), dann Inhaltsseiten und Landingpages direkt hinter der Domain (/ueber-uns),
 * sonst Weiterleitungen alter Adressen aus einem Umzug (z. B. Shopify /products/… → /produkt/…),
 * sonst 404.
 */

type Kind = keyof typeof LEGAL_PAGES;
type Params = {
  params: Promise<{ key: string; pfad: string[] }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

function kindFor(path: string): Kind | null {
  const entry = Object.entries(LEGAL_PAGES).find(([, page]) => page.path === path);
  return entry ? (entry[0] as Kind) : null;
}

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { key, pfad } = await params;
  const kind = pfad.length === 1 ? kindFor(pfad[0]!) : null;
  if (kind) return { title: LEGAL_PAGES[kind].title };
  const page = pfad.length === 1 ? await loadContentPage(key, pfad[0]!) : null;
  return page ? contentPageMetadata(page) : {};
}

const countryName = (code: string) =>
  SHIPPING_COUNTRIES[code as keyof typeof SHIPPING_COUNTRIES] ?? code;

async function ShippingAndPayment({ front }: { front: Front }) {
  const methods = await paymentMethods(front);
  return (
    <div className="space-y-6 leading-relaxed">
      <section className="space-y-3">
        <h2 className="font-display text-2xl font-semibold">Versand</h2>
        {front.zones.length === 0 ? (
          <p>Zurzeit kein Versand.</p>
        ) : (
          <ul className="space-y-3">
            {front.zones.map((zone) => (
              <li key={zone.id} className="rounded-card border border-border p-4">
                <p className="font-medium">{zone.name}</p>
                <p className="text-sm text-muted">{zone.countries.map(countryName).join(", ")}</p>
                <p className="text-sm">
                  Versandkosten {zone.price === 0 ? "kostenlos" : formatPrice(zone.price)}
                  {zone.freeFrom !== null
                    ? `, ab ${formatPrice(zone.freeFrom)} Bestellwert kostenlos`
                    : ""}
                  . Lieferzeit {zone.deliveryTime}.
                </p>
              </li>
            ))}
          </ul>
        )}
        <p className="text-sm text-muted">
          In Länder, die hier nicht stehen, liefern wir nicht.{" "}
          {front.smallBusiness
            ? "Gemäß § 19 UStG wird keine Umsatzsteuer berechnet."
            : "Alle Preise enthalten die gesetzliche Umsatzsteuer."}
        </p>
      </section>
      <section className="space-y-3">
        <h2 className="font-display text-2xl font-semibold">Zahlung</h2>
        {methods.length === 0 ? (
          <p>Zurzeit ist keine Zahlart verfügbar.</p>
        ) : (
          <ul className="space-y-3">
            {methods.map((m) => (
              <li key={m.id}>
                <p className="font-medium">{m.label}</p>
                <p className="text-sm text-muted">{m.description}</p>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

export default async function LegalPage({ params, searchParams }: Params) {
  const { key, pfad } = await params;
  const front = await getFront(key);
  if (!front) notFound();
  const base = await shopBase();
  const kind = pfad.length === 1 ? kindFor(pfad[0]!) : null;
  if (!kind) {
    const page = pfad.length === 1 ? await loadContentPage(key, pfad[0]!) : null;
    if (page && contentPath("page", page.page.slug) === `/${page.page.slug}`)
      return <ContentPageView data={page} params={await searchParams} />;
    // Der Shop braucht den Namen selbst (z. B. /aktion, Sprint M20): die Seite liegt unter /seite/
    if (page) permanentRedirect(`${base}${contentPath("page", page.page.slug)}`);
    return redirectOrNotFound(key, `/${pfad.map((p) => decodeURIComponent(p)).join("/")}`);
  }
  const company = front.company;

  let body;
  let title: string = LEGAL_PAGES[kind].title;
  if (kind === "imprint") {
    body = (
      <div className="space-y-4 leading-relaxed">
        <p className="whitespace-pre-line">
          {company ? imprintLines(company).join("\n") : front.shop.name}
        </p>
        {front.legal.imprint.trim() ? <LegalText source={front.legal.imprint} /> : null}
      </div>
    );
  } else if (kind === "shipping") {
    body = <ShippingAndPayment front={front} />;
  } else {
    // Beginnt der Text mit „# Überschrift“, ersetzt sie den Seitentitel (sonst stünde er doppelt)
    const own = /^# (.+)\n*/.exec(front.legal[kind].trim());
    if (own) title = own[1]!.trim();
    const source = own ? front.legal[kind].trim().slice(own[0].length) : front.legal[kind];
    body = source.trim() ? (
      <LegalText source={source} />
    ) : (
      <p className="text-muted">Dieser Text wird gerade vorbereitet.</p>
    );
  }

  return (
    <article className="mx-auto max-w-2xl space-y-6 px-4 py-10">
      <h1 className="font-display text-3xl font-semibold tracking-tight">{title}</h1>
      {body}
      {kind === "withdrawal" ? (
        <p>
          <Link
            href={`${base}/${WITHDRAW_PATH}`}
            className="inline-flex min-h-11 items-center rounded-button border-2 border-text px-5 font-medium"
          >
            Vertrag widerrufen
          </Link>
        </p>
      ) : null}
    </article>
  );
}
