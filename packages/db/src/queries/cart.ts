import { and, asc, eq, isNull, sql } from "drizzle-orm";
import type { Tx } from "../client.js";
import { formatPrice, variantLabel, type VariantContent } from "../catalog-rules.js";
import {
  cartItems,
  carts,
  productFiles,
  productImages,
  products,
  sellingPlans,
  shippingZones,
  stockLevels,
  variants,
} from "../schema/index.js";
import { boxLabel, type BoxItem } from "../box-rules.js";
import { prepaidPrice, type PlanTerms } from "../subscription-rules.js";
import { boxOfVariant, packBox, resolveSelection } from "./boxes.js";
import type { Membership } from "./membership.js";
import {
  discounted,
  nextTier,
  oneTimePrice,
  tierPercent,
  type PriceGroup,
  type PriceTier,
} from "../group-price-rules.js";
import { tiersForProducts } from "./customer-groups.js";
import { planCoversVariant, plansForVariant, planTerms } from "./selling-plans.js";
import { membersOnlyProduct, type StoredImageRef } from "./storefront.js";
import { getOffer } from "./offers.js";
import { offerPrice } from "../offer-rules.js";
import { activeSalePrices } from "./sales.js";

/* Warenkorb und Versandzonen. Alle Funktionen erwarten withTenant (Tenant des Shops). */

export const MAX_CART_QUANTITY = 99;

export class CartError extends Error {
  constructor(
    readonly code:
      | "not_found"
      | "sold_out"
      | "subscription_only"
      | "plan_unavailable"
      | "members_only"
      | "offer_ended",
  ) {
    super(code);
  }
}

export type ShippingZone = typeof shippingZones.$inferSelect;

export async function listShippingZones(tx: Tx): Promise<ShippingZone[]> {
  return tx
    .select()
    .from(shippingZones)
    .orderBy(asc(shippingZones.position), asc(shippingZones.createdAt));
}

export async function createShippingZone(
  tx: Tx,
  tenantId: string,
  input: {
    name: string;
    countries: string[];
    price: number;
    freeFrom: number | null;
    deliveryTime: string;
    /** Versand je Abo-Lieferung (Sprint S1); fehlt = unverändert, null = wie normal */
    subscriptionPrice?: number | null;
  },
): Promise<void> {
  await tx.insert(shippingZones).values({ tenantId, ...input });
}

export async function updateShippingZone(
  tx: Tx,
  id: string,
  input: {
    name: string;
    countries: string[];
    price: number;
    freeFrom: number | null;
    deliveryTime: string;
    /** Versand je Abo-Lieferung (Sprint S1); fehlt = unverändert, null = wie normal */
    subscriptionPrice?: number | null;
  },
): Promise<void> {
  await tx.update(shippingZones).set(input).where(eq(shippingZones.id, id));
}

export async function deleteShippingZone(tx: Tx, id: string): Promise<void> {
  await tx.delete(shippingZones).where(eq(shippingZones.id, id));
}

export async function createCart(
  tx: Tx,
  tenantId: string,
  shopId: string,
  country = "DE",
): Promise<string> {
  const [row] = await tx
    .insert(carts)
    .values({ tenantId, shopId, country })
    .returning({ id: carts.id });
  return row!.id;
}

/** Abo-Plan einer Korbposition: Bedingungen wie beim Abschluss, plus ID */
export type CartLinePlan = PlanTerms & { id: string };

export interface CartLine {
  variantId: string;
  /** null = Einmalkauf */
  sellingPlanId: string | null;
  plan: CartLinePlan | null;
  sku: string;
  productTitle: string;
  productSlug: string;
  label: string;
  /**
   * Stückpreis dieser Bestellung – im Abo nach dem Rabatt der ersten Lieferung, beim Einmalkauf
   * eines Mitglieds nach dem Mitgliederrabatt (S8)
   */
  priceGross: number;
  /** Stückpreis des Artikels ohne Abo-Rabatt */
  listPrice: number;
  taxRate: number;
  /** Inhalt für den Grundpreis (KI Automat Sprint 1); null = keiner */
  content: VariantContent | null;
  quantity: number;
  stock: number;
  /** Artikel noch aktiv? Inaktive bleiben sichtbar, können aber nicht bestellt werden */
  available: boolean;
  /** Artikel gibt es nur im Abo */
  subscriptionOnly: boolean;
  /** Abo-Box (S7): Inhalt dieser Lieferung; null = keine Box */
  selection: BoxItem[] | null;
  /** Wird versendet; false bei Lieferart „ohne Versand“ (S8) */
  ships: boolean;
  /** Nur für Mitglieder (S8), selbst oder über die Kategorie */
  membersOnly: boolean;
  /** Artikel mit Dateien zum Herunterladen (S8) – Kasse fragt die Zustimmung ab */
  digital: boolean;
  /**
   * Warum die Position so nicht bestellbar ist (Abo aus, Plan nicht mehr für den Artikel,
   * Mindestbestellwert, „nur im Abo“, „nur für Mitglieder“); null = in Ordnung
   */
  subscriptionProblem: string | null;
  image: StoredImageRef | null;
  /**
   * Staffelpreis (C14), nur beim Einmalkauf: `percent` = die Stufe macht den Preis (sonst null),
   * `next` = nächste Stufe mit mehr Rabatt; null = der Artikel hat keine Staffel
   */
  tier: { percent: number | null; next: (PriceTier & { missing: number }) | null } | null;
  /**
   * Angebot je Charge (KI Automat Sprint 2); null = normale Ware. `problem`: „ended“ = Angebot
   * vorbei (entfernen oder zum normalen Preis nehmen), „price_changed“ = der Preis ist nicht
   * mehr der, den der Kunde gesehen hat (neu bestätigen). Beides sperrt die Kasse.
   */
  offer: CartOffer | null;
  /**
   * Befristeter Rabatt (Sprint M19), nur beim Einmalkauf und nur, wenn er den Preis macht;
   * `reference` = niedrigster Preis der letzten 30 Tage
   */
  sale: { percent: number; endsOn: string; reference: number } | null;
}

export interface CartOffer {
  id: string;
  /** Charge, aus der die Position gebucht wird */
  batchId: string;
  percent: number;
  bestBefore: string;
  endsOn: string;
  batchNumber: string;
  /** Preis, den der Kunde zuletzt gesehen und bestätigt hat */
  seenPrice: number | null;
  problem: "ended" | "price_changed" | null;
}

export interface Cart {
  id: string;
  country: string;
  lines: CartLine[];
  /** Eingegebener Rabattcode (P2), ungeprüft */
  discountCode: string | null;
  /** Mitgliedschaft der angemeldeten Adresse (S8); null = kein Mitglied oder nicht angemeldet */
  member: Membership | null;
  /** Kundengruppe der angemeldeten Adresse (B2B-Preise, C12); null = keine */
  group: PriceGroup | null;
}

/**
 * Korb laden; null, wenn es ihn nicht gibt (z. B. Cookie aus einem anderen Shop). `member` ist die
 * Mitgliedschaft der im Kundenportal angemeldeten Adresse – nur dann gelten Mitgliederrabatt auf
 * Einmalkäufe und Artikel „nur für Mitglieder“ (S8).
 */
export async function getCart(
  tx: Tx,
  cartId: string,
  shopId: string,
  member: Membership | null = null,
  /** Kundengruppe (C12): fester Gruppenpreis bzw. Gruppenrabatt auf Einmalkäufe */
  group: PriceGroup | null = null,
): Promise<Cart | null> {
  const [cart] = await tx
    .select()
    .from(carts)
    .where(and(eq(carts.id, cartId), eq(carts.shopId, shopId)));
  if (!cart) return null;
  const rows = await tx
    .select({
      variantId: variants.id,
      productId: variants.productId,
      plan: sellingPlans,
      sku: variants.sku,
      optionValues: variants.optionValues,
      listPrice: variants.priceGross,
      taxRate: variants.taxRate,
      content: sql<VariantContent | null>`case when ${variants.contentAmount} is null then null
        else json_build_object('amount', ${variants.contentAmount}, 'unit', ${variants.contentUnit}) end`,
      quantity: cartItems.quantity,
      selection: cartItems.selection,
      offerId: cartItems.batchOfferId,
      seenPrice: cartItems.seenPrice,
      stock: sql<number>`coalesce(${stockLevels.onHand}, 0)`,
      productTitle: products.title,
      productSlug: products.slug,
      productOptions: products.options,
      available: products.active,
      subscriptionOnly: products.subscriptionOnly,
      membersOnly: membersOnlyProduct,
      digital: sql<boolean>`exists (select 1 from ${productFiles} pf where pf.product_id = ${products.id})`,
      // Bild der Variante, sonst ein allgemeines, erst zuletzt das einer anderen Variante
      image: sql<StoredImageRef | null>`(
        select json_build_object('basePath', i.base_path, 'widths', i.widths, 'alt', i.alt, 'width', i.width, 'height', i.height)
        from ${productImages} i where i.product_id = ${products.id}
        order by case when i.variant_id = ${variants.id} then 0 when i.variant_id is null then 1 else 2 end,
          i.position limit 1)`,
    })
    .from(cartItems)
    .innerJoin(variants, eq(variants.id, cartItems.variantId))
    .innerJoin(products, eq(products.id, variants.productId))
    .leftJoin(sellingPlans, eq(sellingPlans.id, cartItems.sellingPlanId))
    .leftJoin(stockLevels, eq(stockLevels.variantId, variants.id))
    .where(eq(cartItems.cartId, cartId))
    .orderBy(asc(cartItems.createdAt));
  // Mehrartikel-Rabatt (S6): Positionen je Plan
  const perPlan = new Map<string, number>();
  for (const { plan } of rows) if (plan) perPlan.set(plan.id, (perPlan.get(plan.id) ?? 0) + 1);
  // Staffelpreise (C14): Menge je Artikel über alle Varianten, nur Einmalkäufe
  const perProduct = new Map<string, number>();
  for (const r of rows)
    if (!r.plan && !r.offerId)
      perProduct.set(r.productId, (perProduct.get(r.productId) ?? 0) + r.quantity);
  const tiers = await tiersForProducts(tx, [...perProduct.keys()], group?.id ?? null);
  // Befristeter Rabatt (M19): gilt beim Einmalkauf, wenn er niedriger ist als die anderen Preise
  const sales = await activeSalePrices(
    tx,
    rows.filter((r) => !r.plan && !r.offerId).map((r) => r.variantId),
  );
  const lines: CartLine[] = [];
  for (const {
    optionValues,
    productOptions,
    plan,
    selection,
    productId,
    offerId,
    seenPrice,
    ...r
  } of rows) {
    if (offerId) {
      lines.push(await offerLine(tx, r, offerId, seenPrice, optionValues, productOptions, member));
      continue;
    }
    const terms = plan ? { id: plan.id, ...planTerms(plan) } : null;
    // Abo-Box (S7): Bestand und Text aus dem Inhalt
    const box = await packBox(tx, r.variantId, selection, new Date());
    if (box.items) r.stock = box.stock ?? 0;
    const steps = plan ? undefined : tiers.get(productId);
    const quantity = perProduct.get(productId) ?? 0;
    const percent = steps ? tierPercent(steps, quantity) : 0;
    const sale = plan ? undefined : sales.get(r.variantId);
    const withSale = (price: number) => (sale ? Math.min(price, sale.price) : price);
    const withoutTier = withSale(
      oneTimePrice(r.listPrice, r.variantId, member?.percent ?? null, group),
    );
    const oneTime = withSale(
      oneTimePrice(r.listPrice, r.variantId, member?.percent ?? null, group, percent),
    );
    // Nächste Stufe nur nennen, wenn sie den Preis wirklich senkt (Gruppe/Mitglied evtl. besser)
    const next = steps ? nextTier(steps, quantity) : null;
    lines.push({
      ...r,
      selection: box.items,
      ships: box.ships,
      label: box.items?.length ? boxLabel(box.items) : variantLabel(optionValues, productOptions),
      sellingPlanId: plan?.id ?? null,
      plan: terms,
      priceGross: terms
        ? prepaidPrice(r.listPrice, terms, 1, perPlan.get(terms.id))
        : // Einmalkauf: der niedrigste aus Liste, Mitglied (S8), Gruppe (C12) und Staffel (C14)
          oneTime,
      tier: steps
        ? {
            percent: oneTime < withoutTier ? percent : null,
            next: next && discounted(r.listPrice, next.percent) < oneTime ? next : null,
          }
        : null,
      // Gesperrt für Nicht-Mitglieder zuerst, dann Box nicht packbar (Inhalt nicht geplant, …)
      subscriptionProblem:
        r.membersOnly && !member
          ? "Nur für Mitglieder"
          : box.problem
            ? box.problem
            : !plan
              ? r.subscriptionOnly && (await plansForVariant(tx, r.variantId)).length > 0
                ? "Nur im Abo erhältlich"
                : null
              : (await planCoversVariant(tx, plan.id, r.variantId))
                ? null
                : "Dieses Abo gibt es nicht mehr",
      offer: null,
      sale:
        sale && !terms && oneTime === sale.price
          ? { percent: sale.percent, endsOn: sale.endsOn, reference: sale.reference }
          : null,
    });
  }
  // Mindestbestellwert je Plan: alle Positionen im selben Plan zusammen
  for (const line of lines) {
    const min = line.plan?.minOrderValue;
    if (!min || line.subscriptionProblem) continue;
    const value =
      lines
        .filter((l) => l.sellingPlanId === line.sellingPlanId)
        // Prepaid (S7): der Block zählt je Lieferung
        .reduce((sum, l) => sum + l.priceGross * l.quantity, 0) /
      (line.plan!.prepaid?.deliveries ?? 1);
    if (value < min) {
      line.subscriptionProblem = `Im Abo „${line.plan!.name}“ mindestens ${formatPrice(min)} je Lieferung`;
    }
  }
  return {
    id: cart.id,
    country: cart.country,
    lines,
    discountCode: cart.discountCode,
    member,
    group,
  };
}

type CartRow = Omit<
  CartLine,
  | "sellingPlanId"
  | "plan"
  | "label"
  | "priceGross"
  | "selection"
  | "ships"
  | "subscriptionProblem"
  | "tier"
  | "offer"
  | "sale"
>;

/**
 * Position aus einem Angebot je Charge: Preis = Listenpreis minus die Stufe von heute, für alle
 * gleich (kein Mitglieder-, Gruppen- oder Staffelrabatt obendrauf), Bestand = die Charge.
 */
async function offerLine(
  tx: Tx,
  r: CartRow,
  offerId: string,
  seenPrice: number | null,
  optionValues: Record<string, string>,
  productOptions: Parameters<typeof variantLabel>[1],
  member: Membership | null,
): Promise<CartLine> {
  const offer = await getOffer(tx, offerId);
  const active = offer?.active ?? false;
  const price = offerPrice(r.listPrice, offer?.percent ?? 0);
  const problem: CartOffer["problem"] = !active
    ? "ended"
    : seenPrice !== price
      ? "price_changed"
      : null;
  return {
    ...r,
    stock: active ? offer!.stock : 0,
    selection: null,
    ships: true,
    label: variantLabel(optionValues, productOptions),
    sellingPlanId: null,
    plan: null,
    priceGross: price,
    tier: null,
    sale: null,
    subscriptionProblem:
      r.membersOnly && !member
        ? "Nur für Mitglieder"
        : problem === "ended"
          ? "Das Angebot ist beendet – bitte entfernen oder zum normalen Preis nehmen"
          : problem === "price_changed"
            ? "Der Angebotspreis hat sich geändert – bitte neu bestätigen"
            : null,
    offer: offer
      ? {
          id: offer.id,
          batchId: offer.batchId,
          percent: offer.percent,
          bestBefore: offer.bestBefore,
          endsOn: offer.endsOn,
          batchNumber: offer.batchNumber,
          seenPrice,
          problem,
        }
      : {
          id: offerId,
          batchId: "",
          percent: 0,
          bestBefore: "",
          endsOn: "",
          batchNumber: "",
          seenPrice,
          problem,
        },
  };
}

async function variantInfo(tx: Tx, variantId: string, selection: BoxItem[] | null = null) {
  const [row] = await tx
    .select({
      stock: sql<number>`coalesce(${stockLevels.onHand}, 0)`,
      active: products.active,
      subscriptionOnly: products.subscriptionOnly,
      box: products.box,
      isSet: products.isSet,
      delivery: products.delivery,
      membersOnly: membersOnlyProduct,
    })
    .from(variants)
    .innerJoin(products, eq(products.id, variants.productId))
    .leftJoin(stockLevels, eq(stockLevels.variantId, variants.id))
    .where(eq(variants.id, variantId));
  if (!row) return null;
  // Abo-Box (S7) und Set (J): so oft, wie sich der Inhalt packen lässt; ohne Versand (S8) unbegrenzt
  if (row.box || row.isSet || row.delivery === "none")
    row.stock = (await packBox(tx, variantId, selection, new Date())).stock ?? 0;
  return row;
}

function lineWhere(
  cartId: string,
  variantId: string,
  sellingPlanId: string | null,
  offerId: string | null = null,
) {
  return and(
    eq(cartItems.cartId, cartId),
    eq(cartItems.variantId, variantId),
    sellingPlanId === null
      ? isNull(cartItems.sellingPlanId)
      : eq(cartItems.sellingPlanId, sellingPlanId),
    offerId === null ? isNull(cartItems.batchOfferId) : eq(cartItems.batchOfferId, offerId),
  );
}

async function touchCart(tx: Tx, cartId: string) {
  await tx
    .update(carts)
    .set({ updatedAt: sql`now()` })
    .where(eq(carts.id, cartId));
}

/**
 * Menge hinzufügen – als Einmalkauf oder im Abo-Plan `sellingPlanId`. Begrenzt auf den Bestand
 * (und 99); gibt die neue Menge zurück und ob gekürzt wurde. Wirft CartError bei unbekannter,
 * inaktiver oder ausverkaufter Variante, bei „nur im Abo“ ohne Plan, bei einem Plan, der für
 * die Variante nicht (mehr) gilt, und bei „nur für Mitglieder“ ohne `member` (S8).
 */
export async function addToCart(
  tx: Tx,
  tenantId: string,
  cartId: string,
  variantId: string,
  quantity: number,
  sellingPlanId: string | null = null,
  /** Box zum Selbstzusammenstellen (S7): gewählte Artikel; ersetzt eine frühere Auswahl */
  picks: { variantId: string; quantity: number }[] | null = null,
  /** Besucher ist gerade Mitglied (S8) */
  member = false,
): Promise<{ quantity: number; clamped: boolean }> {
  const box = await boxOfVariant(tx, variantId);
  if (box && sellingPlanId === null) throw new CartError("subscription_only");
  const selection = box?.kind === "pick" ? await resolveSelection(tx, box, picks ?? []) : null;
  const info = await variantInfo(tx, variantId, selection);
  if (!info || !info.active) throw new CartError("not_found");
  if (info.membersOnly && !member) throw new CartError("members_only");
  if (info.stock <= 0) throw new CartError("sold_out");
  // „Nur im Abo“ greift nur, solange es ein Abo für die Variante gibt (Abos aus → Einmalkauf)
  if (
    sellingPlanId === null &&
    info.subscriptionOnly &&
    (await plansForVariant(tx, variantId)).length > 0
  ) {
    throw new CartError("subscription_only");
  }
  if (sellingPlanId !== null && !(await planCoversVariant(tx, sellingPlanId, variantId))) {
    throw new CartError("plan_unavailable");
  }
  const [current] = await tx
    .select({ quantity: cartItems.quantity })
    .from(cartItems)
    .where(lineWhere(cartId, variantId, sellingPlanId));
  const wanted = (current?.quantity ?? 0) + quantity;
  const next = Math.min(wanted, info.stock, MAX_CART_QUANTITY);
  await tx
    .insert(cartItems)
    .values({ cartId, tenantId, variantId, sellingPlanId, quantity: next, selection })
    .onConflictDoUpdate({
      target: [
        cartItems.cartId,
        cartItems.variantId,
        cartItems.sellingPlanId,
        cartItems.batchOfferId,
      ],
      set: { quantity: next, selection, updatedAt: sql`now()` },
    });
  await touchCart(tx, cartId);
  return { quantity: next, clamped: next < wanted };
}

/** Menge einer Position setzen (0 = entfernen), begrenzt auf den Bestand. */
export async function setCartQuantity(
  tx: Tx,
  cartId: string,
  variantId: string,
  quantity: number,
  sellingPlanId: string | null = null,
  /** Position aus einem Angebot je Charge: begrenzt auf die Charge */
  offerId: string | null = null,
): Promise<number> {
  const where = lineWhere(cartId, variantId, sellingPlanId, offerId);
  const [line] = await tx.select({ selection: cartItems.selection }).from(cartItems).where(where);
  const stock = offerId
    ? await offerStock(tx, offerId)
    : ((await variantInfo(tx, variantId, line?.selection ?? null))?.stock ?? 0);
  const next = Math.min(Math.max(quantity, 0), stock, MAX_CART_QUANTITY);
  if (next <= 0) await tx.delete(cartItems).where(where);
  else
    await tx
      .update(cartItems)
      .set({ quantity: next, updatedAt: sql`now()` })
      .where(where);
  await touchCart(tx, cartId);
  return next;
}

/**
 * Abo einer Position im Korb ändern: anderes Intervall, Einmalkauf ↔ Abo. Liegt die Variante im
 * Ziel schon im Korb, werden die Mengen zusammengelegt. Wirft CartError wie addToCart.
 */
export async function setCartPlan(
  tx: Tx,
  tenantId: string,
  cartId: string,
  variantId: string,
  from: string | null,
  to: string | null,
): Promise<void> {
  if (from === to) return;
  const [line] = await tx
    .select({ quantity: cartItems.quantity, selection: cartItems.selection })
    .from(cartItems)
    .where(lineWhere(cartId, variantId, from));
  if (!line) return;
  // Die Position liegt schon im Korb; „nur für Mitglieder“ prüft getCart beim Anzeigen und Bestellen
  await addToCart(tx, tenantId, cartId, variantId, line.quantity, to, line.selection, true);
  await tx.delete(cartItems).where(lineWhere(cartId, variantId, from));
}

export async function setCartCountry(tx: Tx, cartId: string, country: string): Promise<void> {
  await tx
    .update(carts)
    .set({ country, updatedAt: sql`now()` })
    .where(eq(carts.id, cartId));
}

async function offerStock(tx: Tx, offerId: string): Promise<number> {
  const offer = await getOffer(tx, offerId);
  return offer?.active ? offer.stock : 0;
}

/**
 * Angebot je Charge in den Korb (KI Automat Sprint 2): eigene Position neben der normalen Ware,
 * begrenzt auf die Charge. Merkt sich den Preis, den der Kunde gerade sieht. Wirft CartError
 * („offer_ended“, wenn das Angebot nicht mehr läuft).
 */
export async function addOfferToCart(
  tx: Tx,
  tenantId: string,
  cartId: string,
  offerId: string,
  quantity: number,
  member = false,
): Promise<{ quantity: number; clamped: boolean; variantId: string }> {
  const offer = await getOffer(tx, offerId);
  if (!offer) throw new CartError("not_found");
  if (!offer.active)
    throw new CartError(offer.endReason === "sold_out" ? "sold_out" : "offer_ended");
  const info = await variantInfo(tx, offer.variantId);
  if (!info || !info.active) throw new CartError("not_found");
  if (info.membersOnly && !member) throw new CartError("members_only");
  const variantId = offer.variantId;
  const [current] = await tx
    .select({ quantity: cartItems.quantity })
    .from(cartItems)
    .where(lineWhere(cartId, variantId, null, offerId));
  const wanted = (current?.quantity ?? 0) + quantity;
  const next = Math.min(wanted, offer.stock, MAX_CART_QUANTITY);
  const [row] = await tx
    .select({ listPrice: variants.priceGross })
    .from(variants)
    .where(eq(variants.id, variantId));
  const seenPrice = offerPrice(row!.listPrice, offer.percent);
  await tx
    .insert(cartItems)
    .values({ cartId, tenantId, variantId, quantity: next, batchOfferId: offerId, seenPrice })
    .onConflictDoUpdate({
      target: [
        cartItems.cartId,
        cartItems.variantId,
        cartItems.sellingPlanId,
        cartItems.batchOfferId,
      ],
      set: { quantity: next, seenPrice, updatedAt: sql`now()` },
    });
  await touchCart(tx, cartId);
  return { quantity: next, clamped: next < wanted, variantId };
}

/** Geänderten Angebotspreis bestätigen: der Kunde hat den neuen Preis gesehen */
export async function confirmOfferPrice(
  tx: Tx,
  cartId: string,
  offerId: string,
  price: number,
): Promise<void> {
  await tx
    .update(cartItems)
    .set({ seenPrice: price, updatedAt: sql`now()` })
    .where(and(eq(cartItems.cartId, cartId), eq(cartItems.batchOfferId, offerId)));
  await touchCart(tx, cartId);
}

/**
 * Angebot vorbei: die Menge als normale Ware zum normalen Preis übernehmen (begrenzt auf den
 * normalen Bestand) und die Angebotsposition entfernen.
 */
export async function offerToRegular(
  tx: Tx,
  tenantId: string,
  cartId: string,
  offerId: string,
): Promise<{ quantity: number; clamped: boolean } | null> {
  const [line] = await tx
    .select({ variantId: cartItems.variantId, quantity: cartItems.quantity })
    .from(cartItems)
    .where(and(eq(cartItems.cartId, cartId), eq(cartItems.batchOfferId, offerId)));
  if (!line) return null;
  await tx
    .delete(cartItems)
    .where(and(eq(cartItems.cartId, cartId), eq(cartItems.batchOfferId, offerId)));
  return addToCart(tx, tenantId, cartId, line.variantId, line.quantity, null, null, true);
}
