import { evaluateShopCheck, type CheckShop, type ShopPage } from "@wawisys/db";
import { shopUrl } from "../urls";

/*
 * KI Automat Sprint 6: Shopseite prüfen wie ein Kunde – Artikelseite mit vorgewähltem Angebot und
 * Startseite mit Banner, ohne Anmeldung (Bruttopreise). Die Auswertung macht @wawisys/db.
 */

const TIMEOUT = 15_000;

async function fetchPage(url: string): Promise<ShopPage | null> {
  try {
    const response = await fetch(url, {
      redirect: "follow",
      cache: "no-store",
      signal: AbortSignal.timeout(TIMEOUT),
      headers: { "user-agent": "wawisys-Pruefung/1.0 (KI Automat)" },
    });
    return { status: response.status, html: await response.text() };
  } catch {
    return null;
  }
}

/** Prüfung für den Shop mit diesem Slug */
export function shopChecker(slug: string): CheckShop {
  const base = shopUrl(slug);
  return async (target) => {
    const [product, home, promotion] = await Promise.all([
      fetchPage(`${base}/produkt/${encodeURIComponent(target.productSlug)}?angebot=1`),
      fetchPage(`${base}/`),
      target.promotion
        ? fetchPage(`${base}/aktion/${encodeURIComponent(target.promotion.slug)}`)
        : null,
    ]);
    return evaluateShopCheck({ product, home, promotion }, target);
  };
}
