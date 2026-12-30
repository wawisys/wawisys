import type { Metadata } from "next";
import Link from "next/link";
import { UserRound } from "lucide-react";
import { notFound, permanentRedirect } from "next/navigation";
import type { ReactNode } from "react";
import { activeServices, googleAdsConversion, needsBanner, toPublicConfig } from "@wawisys/consent";
import { pixelBaseScript } from "@wawisys/apps/chatgpt-ads";
import {
  CommerceTracker,
  ConsentHead,
  ConsentProvider,
  ConsentScript,
  ConsentSettingsLink,
  ConsentUI,
} from "@wawisys/consent/react";
import "@wawisys/consent/styles.css";
import {
  listStorefrontCategories,
  menuContent,
  getReviewSettings,
  getShopFrame,
  needsCancelButton,
  resolveMenu,
  shopMenuItems,
  withTenant,
} from "@wawisys/db";
import type { MenuLink } from "@wawisys/db/menu";
import { WARRANTY_LABEL, WARRANTY_PATH } from "@wawisys/db/warranty-notice";
import { CartButton, CartProvider } from "@/components/cart";
import { MobileMenu } from "@/components/mobile-menu";
import { FOOTER_LINK, ShopFooter } from "@/components/shop-footer";
import { Topbar } from "@/components/topbar";
import { WishlistLink, WishlistProvider } from "@/components/wishlist";
import { SearchForm, SearchLink } from "@/components/search";
import { EditorBridge } from "@/components/editor-bridge";
import { ReviewBadge } from "@/components/reviews/review-badge";
import { SectionList } from "@/sections/section-list";
import { loadCartView } from "@/lib/cart";
import { adminOrigin } from "@/lib/editor";
import { shopGroup, shopMember } from "@/lib/portal";
import { db } from "@/lib/db";
import { savedProductIds } from "@/lib/wishlist";
import { SOURCE_CODE_URL } from "@/lib/env";
import {
  customCssFor,
  customFontCss,
  getFront,
  headerOverlay,
  primaryRedirect,
  shopBase,
  shopOrigin,
  themeAttributes,
  themeStyle,
} from "@/lib/front";
import { headerMenu } from "@/lib/header-menu";
import { shopRobots } from "@/lib/indexing";

type Params = { params: Promise<{ key: string }> };

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const front = await getFront((await params).key);
  if (!front) return {};
  return {
    metadataBase: new URL(await shopOrigin()),
    title: { default: front.shop.name, template: `%s · ${front.shop.name}` },
    // Gilt für jede Seite ohne eigene Beschreibung (SEO-Bereich zeigt das als „geerbt“)
    description: front.seo.seoDescription.trim() || front.theme.heroText || undefined,
    // Vor dem Livegang (Rechtstexte, Sprint C6), in jeder Vorschau und bei ausgeschalteter
    // Aufnahme nicht in Suchmaschinen – gilt für alle Seiten, Artikel und Kategorien
    robots: shopRobots({
      live: front.shop.status === "live",
      searchIndexing: front.searchIndexing,
      preview: front.preview || front.drafts,
    }),
    // Domain-Bestätigung für Search Console, Meta, Bing, Pinterest – auch vor dem Livegang
    verification: front.verification,
  };
}

export default async function SiteLayout({ children, params }: Params & { children: ReactNode }) {
  const { key } = await params;
  const front = await getFront(key);
  if (!front) notFound();
  // Im Seiten-Editor bleibt der Rahmen auf der Adresse, die der Admin geladen hat
  const target = front.editor ? null : await primaryRedirect(front, key);
  if (target) permanentRedirect(target);
  const base = await shopBase();
  // Mitglied (S8): sieht auch die Kategorien „nur für Mitglieder“ und bekommt seinen Rabatt
  const member = await shopMember(front);
  const { header, footer, footer2, frame } = await withTenant(
    db,
    front.shop.tenantId,
    async (tx) => {
      // Menüs (Phase N): vom Händler zusammengestellt oder Standard; nur, was gerade sichtbar ist.
      // Fußzeile 1 enthält immer die Rechtsseiten, Fußzeile 2 die Widerrufsfunktion (§ 356a BGB)
      // und – sobald der Shop Abos hat – den Kündigungsbutton (§ 312k BGB).
      const sources = {
        categories: await listStorefrontCategories(tx, Boolean(member)),
        ...(await menuContent(tx)),
        subscriptions: await needsCancelButton(tx),
        reviews: (await getReviewSettings(tx)).enabled,
      };
      const menus = await shopMenuItems(tx, sources);
      return {
        header: resolveMenu(menus.header.items, sources),
        footer: resolveMenu(menus.footer.items, sources),
        footer2: resolveMenu(menus.footer2.items, sources),
        frame: await getShopFrame(tx),
      };
    },
  );
  const href = (l: MenuLink) => (l.external ? l.href : `${base}${l.href}`);
  const ext = (l: MenuLink) => (l.external ? { target: "_blank", rel: "noopener noreferrer" } : {});
  const menu = headerMenu(header);
  /** Mit Shop-Präfix, für Menüleiste am Handy und Fußzeile */
  const linked = (l: MenuLink): MenuLink => ({
    ...l,
    href: href(l),
    children: l.children.map(linked),
  });
  const cart = await loadCartView(front, member, await shopGroup(front));
  // Merkliste (C13): gemerkte Artikel für die Herzen; im Seiten-Editor keine
  const saved = front.editor ? null : await savedProductIds(front);
  const taxNote = front.smallBusiness
    ? "Gemäß § 19 UStG wird keine Umsatzsteuer berechnet."
    : cart.priceGroup?.showNet
      ? `Preise netto für „${cart.priceGroup.name}“ zzgl. MwSt.; Gesamt inkl. MwSt.`
      : "Alle Preise inkl. MwSt.";
  const logo = front.company?.logoPath;
  // App „Cookie-Banner“: nur, wenn ein Dienst eine Einwilligung braucht (K2) – ohne Tracking kein
  // Banner. Relative Links der Banner-Texte gelten im Shop (auch im Pfad-Modus)
  const consent =
    front.consent && (needsBanner(front.consent) || front.openaiPixel)
      ? toPublicConfig(front.consent)
      : null;
  if (consent) {
    const local = (url: string) => (url.startsWith("/") ? `${base}${url}` : url);
    consent.texts = {
      ...consent.texts,
      policyUrl: local(consent.texts.policyUrl),
      introLinkUrl: local(consent.texts.introLinkUrl),
    };
  }
  const address = front.company
    ? [
        front.company.street,
        [front.company.postalCode, front.company.city].filter(Boolean).join(" "),
      ]
        .filter(Boolean)
        .join(", ")
    : "";

  // Theme v3: Schriftgröße über die Grundgröße der Seite (rem), eigene Schrift per @font-face
  const typeScale = themeStyle(front)["--shop-type-scale"];
  const fontCss = customFontCss(front);
  const overlay = await headerOverlay(front);
  const extraCss = await customCssFor(front);
  const pageCss = [
    typeScale && typeScale !== "1" ? `html{font-size:${Number(typeScale) * 100}%}` : "",
    fontCss ?? "",
    extraCss ?? "",
  ].join("");

  const page = (
    <div
      className="shop flex min-h-dvh flex-col"
      style={themeStyle(front)}
      {...themeAttributes(front)}
    >
      {pageCss ? <style>{pageCss}</style> : null}
      <CartProvider cart={cart} base={base} taxNote={taxNote}>
        <WishlistProvider initial={saved ?? []} enabled={saved !== null}>
          {front.editor ? <EditorBridge adminOrigin={adminOrigin() ?? ""} /> : null}
          {front.preview && !front.editor ? (
            <p className="flex flex-wrap items-center justify-center gap-x-3 bg-ink px-4 py-2 text-center text-xs text-white">
              <span>Vorschau des Entwurfs – Besucher sehen weiter das veröffentlichte Design.</span>
              <a
                href={`${base}/vorschau?ende=1`}
                className="inline-flex min-h-11 items-center underline"
              >
                Vorschau beenden, zurück zu Shop gestalten
              </a>
            </p>
          ) : null}
          {front.drafts && !front.editor ? (
            <p className="flex flex-wrap items-center justify-center gap-x-3 bg-ink px-4 py-2 text-center text-xs text-white">
              <span>
                Vorschau – du siehst auch Artikel und Seiten, die noch nicht veröffentlicht sind.
              </span>
              <a
                href={`${base}/vorschau/inhalt?ende=1`}
                className="inline-flex min-h-11 items-center underline"
              >
                Vorschau beenden
              </a>
            </p>
          ) : null}
          {front.shop.status !== "live" ? (
            <p className="bg-ink px-4 py-2 text-center text-xs text-white">
              Vorschau – dieser Shop ist noch nicht geöffnet. Bestellungen sind nur
              Testbestellungen.
            </p>
          ) : null}
          <Topbar topbar={frame.topbar} base={base} />
          {/* Kopfbereich (Phase W): Abschnitte über der Kopfzeile, auf allen Seiten */}
          <SectionList
            sections={front.theme.templates.header}
            front={front}
            base={base}
            member={Boolean(member)}
          />
          <header
            data-wws="kopfzeile"
            className={
              overlay
                ? "shop-header shop-header-overlay absolute inset-x-0 z-30"
                : "shop-header sticky top-0 z-30 border-b border-border bg-surface/95 backdrop-blur"
            }
          >
            <div className="shop-header-row mx-auto flex h-14 max-w-6xl items-center gap-1 px-4 md:gap-4">
              <MobileMenu
                links={menu.links.map(linked)}
                accountHref={`${base}/konto`}
                shopName={front.shop.name}
              />
              <Link
                href={base || "/"}
                data-wws="logo"
                className="shop-logo flex min-w-0 items-center gap-2"
              >
                {logo ? (
                  // eslint-disable-next-line @next/next/no-img-element -- Logo aus dem gemeinsamen Speicher
                  <img
                    src={`/media/${logo}`}
                    alt={front.shop.name}
                    className="h-8 w-auto max-w-40 object-contain"
                  />
                ) : (
                  <span className="truncate font-display text-xl font-semibold tracking-tight">
                    {front.shop.name}
                  </span>
                )}
              </Link>
              <nav
                aria-label="Kategorien"
                data-wws="menue"
                className="shop-nav hidden flex-1 md:block"
              >
                <ul className="flex flex-wrap gap-x-5 gap-y-1 text-sm">
                  {menu.links.map((l) => (
                    <li key={`${l.href}-${l.label}`} className="group relative">
                      <Link
                        href={href(l)}
                        prefetch={false}
                        className="inline-flex min-h-11 items-center gap-1 hover:text-brand"
                        {...ext(l)}
                      >
                        {l.label}
                        {l.children.length > 0 ? (
                          <span aria-hidden className="text-xs text-muted">
                            ▾
                          </span>
                        ) : null}
                      </Link>
                      {l.children.length > 0 ? (
                        <ul
                          className={`absolute left-0 top-full z-30 hidden max-h-[80vh] overflow-y-auto rounded-card border border-border bg-surface p-2 shadow-lg ${l.children.length > 8 ? "w-max columns-2 gap-2" : "min-w-48"} group-hover:block group-focus-within:block`}
                        >
                          {l.children.map((c) => (
                            <li key={`${c.href}-${c.label}`}>
                              <Link
                                href={href(c)}
                                prefetch={false}
                                className="flex min-h-11 items-center rounded-control px-3 hover:bg-surface-2 hover:text-brand"
                                {...ext(c)}
                              >
                                {c.label}
                              </Link>
                            </li>
                          ))}
                        </ul>
                      ) : null}
                    </li>
                  ))}
                </ul>
              </nav>
              {menu.searchField ? (
                <SearchForm action={`${base}/suche`} className="ml-auto hidden w-44 lg:flex" />
              ) : null}
              <div
                className={`shop-cart ml-auto flex ${menu.searchField ? "lg:ml-0" : ""}`}
                data-wws="warenkorb-knopf"
              >
                <SearchLink
                  href={`${base}/suche`}
                  className={menu.searchField ? "lg:hidden" : ""}
                />
                {/* Kundenkonto (C11); am Handy im Menü */}
                <Link
                  href={`${base}/konto`}
                  aria-label="Mein Konto"
                  className="hidden size-11 items-center justify-center md:inline-flex"
                >
                  <UserRound aria-hidden className="size-5" />
                </Link>
                {saved ? <WishlistLink href={`${base}/merkliste`} /> : null}
                <CartButton count={cart.count} />
              </div>
            </div>
          </header>

          <main className="flex-1">{children}</main>
          {/* Fußbereich (Phase W): Abschnitte über der Fußzeile, auf allen Seiten */}
          <SectionList
            sections={front.theme.templates.footer}
            front={front}
            base={base}
            member={Boolean(member)}
          />

          <ShopFooter
            footer={frame.footer}
            shopName={front.shop.name}
            logo={logo ? `/media/${logo}` : null}
            company={{
              legalName: front.company?.legalName ?? null,
              email: front.company?.email ?? null,
            }}
            address={address}
            columns={[footer.map(linked), footer2.map(linked)]}
            extra={
              <>
                {/* EU-Mitteilung zur Gewährleistung: fest, nicht über die Menüs abwählbar */}
                <li>
                  <Link href={`${base}/${WARRANTY_PATH}`} prefetch={false} className={FOOTER_LINK}>
                    {WARRANTY_LABEL}
                  </Link>
                </li>
                {consent ? (
                  <li>
                    <ConsentSettingsLink className={FOOTER_LINK}>
                      {consent.texts.floatingLabel}
                    </ConsentSettingsLink>
                  </li>
                ) : null}
              </>
            }
            legal={
              // AGPL-3.0 § 13: Link „Quellcode“ (ausgeblendet bei leerem SOURCE_URL), „Shop mit wawisys“ nur mit Badge
              front.badge || SOURCE_CODE_URL ? (
                <p className="flex gap-x-4">
                  {front.badge ? (
                    <a href="https://wawisys.com" className={FOOTER_LINK}>
                      Shop mit wawisys
                    </a>
                  ) : null}
                  {SOURCE_CODE_URL ? (
                    <a href={SOURCE_CODE_URL} className={FOOTER_LINK} rel="noopener">
                      Quellcode
                    </a>
                  ) : null}
                </p>
              ) : null
            }
          />
          {front.theme.reviewBadge !== "aus" ? (
            <ReviewBadge
              tenantId={front.shop.tenantId}
              side={front.theme.reviewBadge}
              base={base}
              aboveConsent={
                Boolean(consent?.design.showFloating) &&
                (consent?.design.floatingPosition === "left") ===
                  (front.theme.reviewBadge === "links")
              }
            />
          ) : null}
        </WishlistProvider>
      </CartProvider>
    </div>
  );
  if (!front.consent || !consent) return page;
  // Google: Ads-Conversion beim Kauf, nur mit Einwilligung in die Werbe-Kategorie
  const adsConversion = googleAdsConversion(front.consent) ?? undefined;
  return (
    <>
      {/* Consent Mode zuerst, dann die (blockierten) Tags – vor allem anderen */}
      <ConsentHead config={front.consent} />
      {front.openaiPixel ? (
        // App „ChatGPT Ads“: OpenAI-Pixel, aktiviert erst nach Einwilligung in die Kategorie
        <ConsentScript
          id="wws-openai-pixel"
          category={front.openaiPixel.category}
          inline={pixelBaseScript(front.openaiPixel.pixelId)}
        />
      ) : null}
      <ConsentProvider config={consent} logUrl={`${base}/einwilligung`}>
        {page}
        <ConsentUI shopName={front.shop.name} />
        {/* E-Commerce-Ereignisse an die Dienste – nur mit Einwilligung (K3) */}
        <CommerceTracker
          services={activeServices(front.consent).map((s) => ({
            id: s.id,
            category: s.category,
            ...(s.id === "google" ? { adsConversion } : {}),
          }))}
        />
      </ConsentProvider>
    </>
  );
}
