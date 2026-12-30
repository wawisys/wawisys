import { headers } from "next/headers";
import { after } from "next/server";
import { clientIp, recordProductClick, recordSearch, takeToken, withTenant } from "@wawisys/db";
import { db } from "@/lib/db";
import type { Front } from "@/lib/front";

/*
 * Zählt für „Beliebt“ unter dem Suchfeld (Q8), was gesucht und angeklickt wird: nur Summen je Tag,
 * nichts über den Besucher. Bots, Vorschau und Seiten-Editor zählen nicht, dieselbe Person nur
 * einmal je Stunde (im Arbeitsspeicher, nicht gespeichert).
 */

const BOT = /bot|crawl|spider|slurp|preview|headless|curl|wget|python|fetch/i;
const HOUR = 3_600_000;

/** Kam der Aufruf von einer Seite desselben Shops? */
export function fromSameHost(referer: string | null, host: string | null): boolean {
  if (!referer || !host) return false;
  try {
    return new URL(referer).host === host;
  } catch {
    return false;
  }
}

export const isBot = (userAgent: string | null) => !userAgent || BOT.test(userAgent);

async function countable(front: Front, what: string): Promise<boolean> {
  if (front.editor || front.preview || front.drafts) return false;
  const h = await headers();
  if (isBot(h.get("user-agent")) || h.get("next-router-prefetch")) return false;
  if (!fromSameHost(h.get("referer"), h.get("x-forwarded-host") ?? h.get("host"))) return false;
  const ip = clientIp(h.get("x-real-ip")) ?? "";
  return takeToken(`beliebt:${front.shop.shopId}:${ip}:${what}`, 1, Date.now(), HOUR) === true;
}

/** Zählen darf die Seite nie aufhalten oder stören */
const later = (work: () => Promise<unknown>) =>
  after(() => work().catch((e: unknown) => console.error("Beliebt zählen:", e)));

export async function countSearch(front: Front, q: string): Promise<void> {
  if (await countable(front, `q:${q.toLowerCase()}`))
    later(() =>
      withTenant(db, front.shop.tenantId, (tx) => recordSearch(tx, front.shop.tenantId, q)),
    );
}

export async function countProductClick(front: Front, productId: string): Promise<void> {
  if (await countable(front, `p:${productId}`))
    later(() =>
      withTenant(db, front.shop.tenantId, (tx) =>
        recordProductClick(tx, front.shop.tenantId, productId),
      ),
    );
}
