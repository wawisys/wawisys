import { and, eq, inArray, isNull, lt, ne, sql } from "drizzle-orm";
import { withTenant, type Database, type Tx } from "../client.js";
import {
  berlinParts,
  mhdWeeklyConfig,
  SHOP_CHECK_ATTEMPTS,
  SHOP_CHECK_LABELS,
  type ShopCheckItem,
} from "../automation-rules.js";
import {
  automationRuns,
  campaigns,
  companyProfiles,
  memberships,
  products,
  shops,
  user,
  variants,
} from "../schema/index.js";
import {
  advanceRuns,
  AutomationError,
  automationLogEntry,
  getAutomation,
  prepareRun,
  type WriteTexts,
} from "./automations.js";
import { campaignForRun, weekCompanions } from "./campaigns.js";
import { endBatchOffer, getOffer } from "./offers.js";
import { restoreRemnant, variantPrices } from "./remnants.js";
import { endRunSales } from "./sales.js";
import { offerContentFor, startOfferMail } from "./offer-mail.js";

/*
 * Wochenlauf nach dem Livegang (KI Automat Sprint 6, Konzept Abschnitt 3): erst die Shopseite
 * prüfen (Preis, Hinweis, Kauf möglich, Banner mit Link), dann zur Mail-Zeit die Angebotsmail –
 * nur wenn die Prüfung bestanden ist. Scheitert die Prüfung dreimal: Angebot und Banner zurück,
 * keine Mail, der Inhaber bekommt Bescheid. Jeder Schritt ist gefahrlos wiederholbar.
 */

/** Was die Prüfung braucht: Artikel und Preis von heute */
export interface ShopCheckTarget {
  runId: string;
  productSlug: string;
  productTitle: string;
  offerPrice: number;
  percent: number;
  /** null = Restbestand */
  bestBefore: string | null;
  /** Rabattaktion (Sprint M20): geprüft werden Aktionsseite, ein Artikel und der Link im Banner */
  promotion?: { slug: string; articles: number } | null;
  attempts: number;
}

export type CheckShop = (target: ShopCheckTarget) => Promise<ShopCheckItem[]>;

/** Ereignis für den Inhaber (Mail aus dem Admin) */
export interface AutomatAlert {
  runId: string;
  subject: string;
  text: string;
}

/** Live-Läufe, deren Shopseite noch nicht geprüft ist */
export async function runsToCheck(tx: Tx, now = new Date()): Promise<ShopCheckTarget[]> {
  const today = berlinParts(now).date;
  const rows = await tx
    .select({
      runId: automationRuns.id,
      offerId: automationRuns.batchOfferId,
      attempts: automationRuns.checkAttempts,
      kind: automationRuns.kind,
      slug: products.slug,
      title: products.title,
    })
    .from(automationRuns)
    .innerJoin(campaigns, eq(campaigns.runId, automationRuns.id))
    .leftJoin(
      variants,
      sql`${variants.id} = coalesce((select variant_id from batch_offers where id = ${automationRuns.batchOfferId}), ${automationRuns.variantId})`,
    )
    .leftJoin(products, eq(products.id, variants.productId))
    .where(and(eq(automationRuns.status, "live"), isNull(automationRuns.checkStatus)));
  const targets: ShopCheckTarget[] = [];
  for (const r of rows) {
    // Restbestand und befristeter Rabatt (M19): Preis und Hinweis auf den Tiefstpreis, kein MHD
    if (r.kind !== "mhd") {
      const view = await campaignForRun(tx, r.runId, today);
      if (!view?.live || !r.slug) continue;
      targets.push({
        runId: r.runId,
        productSlug: r.slug,
        productTitle: r.title ?? view.content.productTitle,
        offerPrice: view.content.offerPrice,
        percent: view.content.percent,
        bestBefore: null,
        promotion: view.content.promotion ?? null,
        attempts: r.attempts,
      });
      continue;
    }
    const offer = r.offerId ? await getOffer(tx, r.offerId, today) : null;
    if (!offer?.active || !r.slug) continue;
    const view = await campaignForRun(tx, r.runId, today);
    if (!view) continue;
    targets.push({
      runId: r.runId,
      productSlug: r.slug,
      productTitle: r.title ?? offer.productTitle,
      offerPrice: view.content.offerPrice,
      percent: view.content.percent,
      bestBefore: offer.bestBefore,
      attempts: r.attempts,
    });
  }
  return targets;
}

/**
 * Ergebnis der Prüfung festhalten. Bestanden → die Mail darf zur Mail-Zeit raus. Nicht bestanden
 * → beim dritten Versuch Angebot beenden (Banner ist damit weg), Lauf fehlgeschlagen. Gibt eine
 * Meldung für den Inhaber zurück, wenn zurückgenommen wurde.
 */
export async function recordShopCheck(
  tx: Tx,
  tenantId: string,
  runId: string,
  items: ShopCheckItem[],
): Promise<AutomatAlert | null> {
  const [run] = await tx
    .select()
    .from(automationRuns)
    .where(and(eq(automationRuns.id, runId), eq(automationRuns.status, "live")))
    .for("update");
  if (!run || run.checkStatus) return null;
  const failed = items.filter((i) => !i.ok);
  const attempts = run.checkAttempts + 1;
  if (failed.length === 0) {
    await tx
      .update(automationRuns)
      .set({
        checkStatus: "passed",
        checkResult: items,
        checkAttempts: attempts,
        checkedAt: sql`now()`,
        updatedAt: sql`now()`,
      })
      .where(eq(automationRuns.id, runId));
    await automationLogEntry(
      tx,
      tenantId,
      run.automationId,
      "Shopseite geprüft: Preis, Hinweis, Kauf möglich, Banner mit Link",
      { runId, detail: { attempts } },
    );
    return null;
  }
  const why = failed.map((i) => `${SHOP_CHECK_LABELS[i.key]}: ${i.message}`).join("; ");
  if (attempts < SHOP_CHECK_ATTEMPTS) {
    await tx
      .update(automationRuns)
      .set({ checkResult: items, checkAttempts: attempts, updatedAt: sql`now()` })
      .where(eq(automationRuns.id, runId));
    await automationLogEntry(
      tx,
      tenantId,
      run.automationId,
      `Prüfung der Shopseite (Versuch ${attempts} von ${SHOP_CHECK_ATTEMPTS}) nicht bestanden – ${why}`,
      { runId },
    );
    return null;
  }
  if (run.batchOfferId) await endBatchOffer(tx, run.batchOfferId);
  // Befristeter Rabatt (M19): sofort wieder der normale Preis
  await endRunSales(tx, run, "check");
  // Restbestand: Senkung zurücknehmen, der Artikel kommt in einer späteren Woche wieder infrage
  if (run.kind === "remnant" && run.variantId && run.decision?.previousPrices) {
    const [variant] = await tx
      .select({ productId: variants.productId })
      .from(variants)
      .where(eq(variants.id, run.variantId));
    if (variant) {
      const reduced = await variantPrices(tx, variant.productId);
      await restoreRemnant(tx, variant.productId, run.decision.previousPrices, reduced, {
        unflag: run.decision.source === "auto",
      });
    }
  }
  await tx
    .update(automationRuns)
    .set({
      status: "failed",
      checkStatus: "failed",
      checkResult: items,
      checkAttempts: attempts,
      checkedAt: sql`now()`,
      mailStatus: "skipped",
      error: `Prüfung der Shopseite: ${why}`,
      updatedAt: sql`now()`,
    })
    .where(eq(automationRuns.id, runId));
  await automationLogEntry(
    tx,
    tenantId,
    run.automationId,
    run.kind === "remnant"
      ? `Prüfung der Shopseite nicht bestanden – Preissenkung und Banner zurückgenommen, keine Mail. ${why}`
      : run.kind === "sale"
        ? `Prüfung der Shopseite nicht bestanden – Rabatt beendet, Banner zurückgenommen, keine Mail. ${why}`
        : `Prüfung der Shopseite nicht bestanden – Angebot und Banner zurückgenommen, keine Mail. ${why}`,
    { runId },
  );
  return {
    runId,
    subject: "KI Automat: Wochenangebot zurückgenommen",
    text: `Nach dem Livegang hat wawisys die Shopseite ${attempts}-mal geprüft – ohne Erfolg:\n\n${failed
      .map((i) => `- ${SHOP_CHECK_LABELS[i.key]}: ${i.message}`)
      .join(
        "\n",
      )}\n\n${run.kind === "mhd" ? "Das Angebot ist beendet" : run.promotionId ? "Die normalen Preise gelten wieder" : "Der alte Preis gilt wieder"}, das normale Banner ist zurück, die Angebotsmail geht nicht raus. Details stehen im Protokoll des KI Automat.`,
  };
}

/**
 * Angebotsmail zur Mail-Zeit (Sprint 6): nur nach bestandener Prüfung. Ohne geprüften Mailserver,
 * ohne Empfänger oder bei abgeschalteter automatischer Mail einmal im Protokoll vermerkt.
 */
export async function sendDueOfferMails(
  tx: Tx,
  tenantId: string,
  now = new Date(),
): Promise<number> {
  const automation = await getAutomation(tx, tenantId);
  if (automation.pausedAt) return 0;
  const config = mhdWeeklyConfig(automation.config);
  const due = await tx
    .select()
    .from(automationRuns)
    .where(
      and(
        eq(automationRuns.automationId, automation.id),
        eq(automationRuns.status, "live"),
        eq(automationRuns.checkStatus, "passed"),
        isNull(automationRuns.mailStatus),
        lt(automationRuns.mailAt, new Date(now.getTime() + 1)),
      ),
    )
    .for("update", { skipLocked: true });
  let started = 0;
  const handled = new Set<string>();
  // MHD vor Restposten: das MHD-Angebot trägt Betreff und Knopf der gemeinsamen Mail
  due.sort((a, b) => Number(a.kind === "remnant") - Number(b.kind === "remnant"));
  for (const run of due) {
    if (handled.has(run.id)) continue;
    const mark = (ids: string[], mailStatus: "started" | "skipped" | "manual") =>
      tx
        .update(automationRuns)
        .set({ mailStatus, updatedAt: sql`now()` })
        .where(inArray(automationRuns.id, ids));
    // Weitere laufende Angebote derselben Woche (Sprint M15): eine gemeinsame Mail. Steht die
    // Prüfung der Shopseite eines davon noch aus, wartet die Mail – sonst bekämen die Leute nur
    // eins, denn je Woche geht höchstens eine Angebotsmail raus.
    const peers = await tx
      .select({
        id: automationRuns.id,
        checkStatus: automationRuns.checkStatus,
        liveAt: automationRuns.liveAt,
      })
      .from(automationRuns)
      .where(
        and(
          eq(automationRuns.automationId, automation.id),
          eq(automationRuns.periodKey, run.periodKey),
          eq(automationRuns.status, "live"),
          isNull(automationRuns.mailStatus),
          ne(automationRuns.id, run.id),
        ),
      );
    // Höchstens einen Tag nach dessen Livegang – kommt die Prüfung nie zustande, geht die Mail ohne
    const pending = (p: (typeof peers)[number]) =>
      p.checkStatus === null && (p.liveAt?.getTime() ?? 0) > now.getTime() - 86_400_000;
    if (peers.some(pending)) continue;
    const together = [run.id, ...peers.filter((p) => p.checkStatus === "passed").map((p) => p.id)];
    for (const id of together) handled.add(id);
    if (!config.autoMail) {
      await mark(together, "manual");
      await automationLogEntry(
        tx,
        tenantId,
        automation.id,
        "Angebotsmail: automatischer Versand ist aus – senden im Reiter „E-Mail“",
        { runId: run.id },
      );
      continue;
    }
    const today = berlinParts(now).date;
    const campaign = await campaignForRun(tx, run.id, today);
    if (!campaign) continue;
    const companions = (await weekCompanions(tx, campaign, today)).filter((c) =>
      together.includes(c.runId),
    );
    try {
      // Sicherungspunkt: scheitert der Start, bleibt der Rest der Transaktion
      await tx.transaction((inner) =>
        startOfferMail(
          inner,
          tenantId,
          campaign.id,
          offerContentFor(campaign, companions),
          null,
          now,
        ),
      );
      await mark(together, "started");
      started++;
    } catch (error) {
      if (!(error instanceof AutomationError)) throw error;
      await mark(together, "skipped");
      await automationLogEntry(
        tx,
        tenantId,
        automation.id,
        `Keine Angebotsmail: ${error.message}`,
        { runId: run.id },
      );
    }
  }
  return started;
}

/**
 * Ein Takt für eine Firma: vorbereiten, wenn fällig, Läufe weiterschalten, Shopseite prüfen,
 * Angebotsmail starten. Gibt Meldungen für den Inhaber zurück.
 */
export async function automationTick(
  db: Database,
  tenantId: string,
  writeTexts: WriteTexts,
  checkShop: CheckShop,
  now = new Date(),
): Promise<AutomatAlert[]> {
  await prepareRun(db, tenantId, writeTexts, { now });
  await withTenant(db, tenantId, (tx) => advanceRuns(tx, tenantId, now));
  const alerts: AutomatAlert[] = [];
  const targets = await withTenant(db, tenantId, (tx) => runsToCheck(tx, now));
  for (const target of targets) {
    // Abruf außerhalb der Transaktion – die Seite kann dauern
    const items = await checkShop(target).catch((error: unknown) => [
      {
        key: "page" as const,
        ok: false,
        message: `Prüfung nicht möglich: ${error instanceof Error ? error.message : String(error)}`,
      },
    ]);
    const alert = await withTenant(db, tenantId, (tx) =>
      recordShopCheck(tx, tenantId, target.runId, items),
    );
    if (alert) alerts.push(alert);
  }
  await withTenant(db, tenantId, (tx) => sendDueOfferMails(tx, tenantId, now));
  return alerts;
}

/** Shop und Empfänger für Meldungen des Automaten: Firmenadresse, sonst der Inhaber */
export async function automatContact(
  tx: Tx,
): Promise<{ to: string | null; shopName: string; shopSlug: string } | null> {
  const [shop] = await tx.select({ name: shops.name, slug: shops.slug }).from(shops).limit(1);
  if (!shop) return null;
  const [company] = await tx.select({ email: companyProfiles.email }).from(companyProfiles);
  const [owner] = await tx
    .select({ email: user.email })
    .from(memberships)
    .innerJoin(user, eq(user.id, memberships.userId))
    .where(eq(memberships.role, "owner"))
    .limit(1);
  return { to: company?.email ?? owner?.email ?? null, shopName: shop.name, shopSlug: shop.slug };
}
