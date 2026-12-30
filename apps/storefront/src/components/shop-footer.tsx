import Link from "next/link";
import type { ReactNode } from "react";
import {
  copyrightLine,
  SOCIAL_NETWORKS,
  type ShopFooter as FooterData,
  type SocialNetwork,
} from "@wawisys/db/frame";
import type { MenuLink } from "@wawisys/db/menu";

export const FOOTER_LINK =
  "inline-flex min-h-11 items-center underline-offset-4 hover:text-brand hover:underline md:min-h-9";

/** Fußzeile (Q8): Anbieter, zwei Linkspalten aus dem Menü, darunter Copyright */
export function ShopFooter({
  footer,
  shopName,
  logo,
  company,
  address,
  columns,
  extra,
  legal,
}: {
  footer: FooterData;
  shopName: string;
  /** Adresse des Logos oder null */
  logo: string | null;
  company: { legalName: string | null; email: string | null };
  address: string;
  /** Links aus Fußzeile 1 und 2, fertig mit Shop-Präfix */
  columns: [MenuLink[], MenuLink[]];
  /** Feste Einträge der zweiten Spalte (Gewährleistung, Cookies) als <li> */
  extra: ReactNode;
  /** Neben dem Copyright: „Shop mit wawisys“, Quellcode */
  legal: ReactNode;
}) {
  const social = (Object.keys(SOCIAL_NETWORKS) as SocialNetwork[]).filter((n) => footer.social[n]);
  const list = (links: MenuLink[], more?: ReactNode) => (
    <ul>
      {links.map((l) => (
        <li key={`${l.href}-${l.label}`}>
          <Link
            href={l.href}
            prefetch={false}
            className={FOOTER_LINK}
            {...(l.external ? { target: "_blank", rel: "noopener noreferrer" } : {})}
          >
            {l.label}
          </Link>
        </li>
      ))}
      {more}
    </ul>
  );
  const heading = (title: string) =>
    title ? <p className="mb-1 font-display text-base font-semibold">{title}</p> : null;
  return (
    <footer
      data-wws="fusszeile"
      className="shop-footer mt-16 border-t border-border bg-surface-2 text-sm"
    >
      <div className="mx-auto grid max-w-6xl grid-cols-2 gap-x-6 gap-y-8 px-4 py-10 md:grid-cols-[2fr_1fr_1fr] md:gap-x-12 md:py-14">
        <div className="col-span-2 space-y-3 md:col-span-1">
          {logo ? (
            // eslint-disable-next-line @next/next/no-img-element -- Logo aus dem gemeinsamen Speicher
            <img src={logo} alt={shopName} className="h-8 w-auto max-w-40 object-contain" />
          ) : (
            <p className="font-display text-xl font-semibold tracking-tight">{shopName}</p>
          )}
          {footer.text ? <p className="max-w-sm text-muted">{footer.text}</p> : null}
          {footer.showAddress ? (
            <address className="text-muted not-italic">
              {company.legalName && (logo || company.legalName !== shopName) ? (
                <span className="block">{company.legalName}</span>
              ) : null}
              {address ? <span className="block">{address}</span> : null}
            </address>
          ) : null}
          {footer.showEmail && company.email ? (
            <p>
              <a
                href={`mailto:${company.email}`}
                className={`${FOOTER_LINK} font-medium text-brand`}
              >
                {company.email}
              </a>
            </p>
          ) : null}
          {social.length > 0 ? (
            <ul aria-label="Soziale Netzwerke" className="flex flex-wrap gap-x-4">
              {social.map((n) => (
                <li key={n}>
                  <a
                    href={footer.social[n]}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={FOOTER_LINK}
                  >
                    {SOCIAL_NETWORKS[n]}
                  </a>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
        <nav aria-label={footer.title1 || "Fußzeile"} className="min-w-0">
          {heading(footer.title1)}
          {list(columns[0])}
        </nav>
        <nav aria-label={footer.title2 || "Verträge"} className="min-w-0">
          {heading(footer.title2)}
          {list(columns[1], extra)}
        </nav>
      </div>
      <div className="border-t border-border">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-6 px-4 py-2 text-xs text-muted">
          <p className="py-2">
            {copyrightLine(footer.copyright, shopName, new Date().getFullYear())}
          </p>
          {legal}
        </div>
      </div>
    </footer>
  );
}
