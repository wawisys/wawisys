import { cache } from "react";
import { cookies } from "next/headers";
import {
  membershipOf,
  priceGroupOf,
  PASSWORD_RESET_MINUTES,
  PORTAL_SESSION_HOURS,
  portalEmail,
  portalSessionInfo,
  withTenant,
  type Membership,
  type PriceGroup,
} from "@wawisys/db";
import { CART_COOKIE_OPTIONS } from "./cart";
import { db } from "./db";
import type { Front } from "./front";

/*
 * Kundenportal (Sprint S4): Sitzung als Cookie je Shop, kurze Laufzeit, nur der Hash in der DB.
 * Dieselbe Anmeldung weist im Shop eine Mitgliedschaft nach (S8).
 */

export const portalCookie = (shopId: string) => `wws_abo_${shopId.slice(0, 8)}`;

export const PORTAL_COOKIE_OPTIONS = {
  ...CART_COOKIE_OPTIONS,
  maxAge: PORTAL_SESSION_HOURS * 60 * 60,
};

/** Angemeldete Adresse im Kundenportal oder null */
export async function portalSession(
  front: Front,
): Promise<{ email: string; session: string } | null> {
  const session = (await cookies()).get(portalCookie(front.shop.shopId))?.value;
  if (!session) return null;
  const email = await withTenant(db, front.shop.tenantId, (tx) => portalEmail(tx, session));
  return email ? { email, session } : null;
}

/** Sitzung fürs Kundenkonto (C11): Adresse, Art (link/password) und Beginn */
export async function accountSession(
  front: Front,
): Promise<{ email: string; session: string; method: string; createdAt: Date } | null> {
  const session = (await cookies()).get(portalCookie(front.shop.shopId))?.value;
  if (!session) return null;
  const info = await withTenant(db, front.shop.tenantId, (tx) => portalSessionInfo(tx, session));
  return info ? { ...info, session } : null;
}

/** Gerade per Link angemeldet (C11): Passwort neu setzen geht dann ohne das alte */
export function freshLinkSession(session: { method: string; createdAt: Date }): boolean {
  return (
    session.method === "link" &&
    Date.now() - session.createdAt.getTime() <= PASSWORD_RESET_MINUTES * 60_000
  );
}

/**
 * Angemeldete Adresse, ihre Mitgliedschaft (S8) und ihre Kundengruppe (B2B-Preise, C12), einmal
 * pro Anfrage. null = nicht angemeldet; `membership`/`group` null = keine.
 */
export const memberSession = cache(
  async (
    front: Front,
  ): Promise<{ email: string; membership: Membership | null; group: PriceGroup | null } | null> => {
    const session = await portalSession(front);
    if (!session) return null;
    return withTenant(db, front.shop.tenantId, async (tx) => ({
      email: session.email,
      membership: await membershipOf(tx, session.email),
      group: await priceGroupOf(tx, session.email),
    }));
  },
);

/** Kundengruppe des Besuchers (C12) oder null */
export async function shopGroup(front: Front): Promise<PriceGroup | null> {
  return (await memberSession(front))?.group ?? null;
}

/** Mitgliedschaft des Besuchers oder null */
export async function shopMember(front: Front): Promise<Membership | null> {
  return (await memberSession(front))?.membership ?? null;
}

/**
 * Anmeldung mit Rückweg: nur Pfade im Shop, die eine Mitgliedschaft brauchen können, die Kasse
 * (Kauf auf Rechnung, O2) und Konto/Abos (C11)
 */
export function isReturnPath(path: string | null | undefined): path is string {
  return Boolean(
    path &&
    /^\/(kasse|konto|merkliste|abo|abo\/\d{1,9}|produkt\/[^/?#]{1,200}|kategorie\/[^/?#]{1,200})$/.test(
      path,
    ),
  );
}
