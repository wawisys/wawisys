import {
  BILLING_INVOICE_JOB,
  BILLING_MAIL_JOB,
  CHATGPT_ADS_JOB,
  claimJob,
  deleteStaleCarts,
  deleteStaleRestockAlerts,
  deleteStaleWishlists,
  refreshBatchExpiry,
  deleteUnverifiedDomains,
  purgeConsentLog,
  deletePendingNewsletter,
  NEWSLETTER_SEND_JOB,
  DOMAIN_JOB,
  finishJob,
  INVOICE_JOB,
  MAIL_JOB,
  MANDATE_REFUND_JOB,
  SUBSCRIPTION_BULK_JOB,
  SUBSCRIPTION_CHARGE_JOB,
  WEBHOOK_JOB,
  withTenant,
  type ClaimedJob,
} from "@wawisys/db";
import { runBillingChecks } from "../billing";
import { db } from "../db";
import { runDhlTracking } from "../dhl-tracking";
import { runAmazonSync } from "../amazon";
import { runEbaySync } from "../ebay";
import { runOttoSync } from "../otto";
import { reconcileOnlinePayments } from "../online-payment";
import { runDunning, runPaymentReminders } from "../payment-reminders";
import {
  runMandateRefund,
  runSubscriptionBulk,
  runSubscriptionCharge,
  runSubscriptionPlanner,
} from "../subscriptions";
import { sendBillingInvoiceMail, sendBillingMail } from "./billing-mail";
import { sendChatgptAdsConversion } from "./chatgpt-ads";
import { runDomainCheck } from "./domain-check";
import { runInvoiceJob } from "./invoice";
import { runShopImport, SHOP_IMPORT_JOB } from "./shop-import";
import { ARCHIVE_IMPORT_JOB, runArchiveImport } from "./archive-import";
import { CONTENT_IMPORT_JOB, runContentImport } from "./content-import";
import { sendNewsletterBatch } from "./newsletter-send";
import { sendOrderMail } from "./order-mail";
import { runRestockAlerts } from "./restock-mail";
import { PRODUCT_IMPORT, runProductImport } from "./product-import";
import { REVIEW_IMPORT, runReviewImport } from "./review-import";
import { deliverWebhook } from "./webhook";
import { runAutomations } from "../automat/run";
import { runReorders } from "../automat/reorder";
import { runShopBlocks } from "../shop-blocks";

/*
 * Worker für Hintergrund-Jobs (ENTSCHEIDUNGEN.md, Punkt 9). Läuft im Admin-Prozess, eine Aufgabe
 * nach der anderen. Mehrere Admin-Container wären kein Problem: claim_job() vergibt jeden Job
 * nur einmal (SKIP LOCKED). Neue Job-Typen hier eintragen.
 */
const HANDLERS: Record<string, (job: ClaimedJob) => Promise<void>> = {
  [PRODUCT_IMPORT]: runProductImport,
  [REVIEW_IMPORT]: runReviewImport,
  [WEBHOOK_JOB]: deliverWebhook,
  [MAIL_JOB]: sendOrderMail,
  [INVOICE_JOB]: runInvoiceJob,
  [DOMAIN_JOB]: runDomainCheck,
  [SHOP_IMPORT_JOB]: runShopImport,
  [ARCHIVE_IMPORT_JOB]: runArchiveImport,
  [CONTENT_IMPORT_JOB]: runContentImport,
  [BILLING_MAIL_JOB]: sendBillingMail,
  [BILLING_INVOICE_JOB]: sendBillingInvoiceMail,
  [SUBSCRIPTION_CHARGE_JOB]: runSubscriptionCharge,
  [MANDATE_REFUND_JOB]: runMandateRefund,
  [SUBSCRIPTION_BULK_JOB]: runSubscriptionBulk,
  [CHATGPT_ADS_JOB]: sendChatgptAdsConversion,
  [NEWSLETTER_SEND_JOB]: sendNewsletterBatch,
};

const IDLE_MS = 2_000;
const CLEANUP_MS = 60 * 60 * 1000;
let lastCleanup = 0;
const AUTOMAT_MS = 5 * 60 * 1000;
let lastAutomat = 0;
const RESTOCK_MS = 60 * 1000;
let lastRestock = 0;

/**
 * Stündlich: Warenkörbe löschen, die 30 Tage nicht angefasst wurden (Datensparsamkeit), und
 * Domains ohne Nachweis nach 24 Stunden – sonst blockierte ein Eintrag die Domain für andere –
 * und Cookie-Einwilligungen nach der Aufbewahrungsfrist der jeweiligen Firma, unbestätigte
 * Newsletter-Anmeldungen nach 30 Tagen (W4), Gast-Merklisten nach 180 Tagen (C13), Einträge „Wieder da“ (C15). Dazu der Lauf der Abrechnung (T2): offene
 * Tarifwechsel, Hinweise zu offenen Zahlungen, Shops ohne gültiges Abo –, die
 * Zahlungserinnerungen bei Vorkasse (O1), die Mahnungen bei Kauf auf Rechnung (O2) und der Planer der Kundenabos (S3): Erinnerungen,
 * Verlängerungen, Abbuchungen. Die DHL-Sendungsverfolgung (P1b) läuft daneben, weil sie zwischen
 * den Abfragen wartet.
 */
async function cleanup(): Promise<void> {
  await reconcilePayments();
  // KI Automat (Sprint 3/6): alle 5 Minuten – Live-Zeit, Prüfung der Shopseite, Angebotsmail
  if (Date.now() - lastAutomat >= AUTOMAT_MS) {
    lastAutomat = Date.now();
    try {
      await runAutomations();
    } catch (error) {
      console.error(
        "[jobs] KI Automat fehlgeschlagen:",
        error instanceof Error ? error.message : error,
      );
    }
    // Nachbestellen (M21): einmal am Tag je Firma, ab ihrer Uhrzeit
    try {
      const n = await runReorders();
      if (n > 0) console.log(`[jobs] Nachbestellen: ${n} Bestellungen angelegt`);
    } catch (error) {
      console.error(
        "[jobs] Nachbestellen fehlgeschlagen:",
        error instanceof Error ? error.message : error,
      );
    }
  }
  // Mail „Wieder da“ (C15): jede Minute nachsehen, wo wieder Ware da ist
  if (Date.now() - lastRestock >= RESTOCK_MS) {
    lastRestock = Date.now();
    try {
      const n = await runRestockAlerts();
      if (n > 0) console.log(`[jobs] ${n} Mails „Wieder da“ eingereiht`);
    } catch (error) {
      console.error(
        "[jobs] „Wieder da“ fehlgeschlagen:",
        error instanceof Error ? error.message : error,
      );
    }
  }
  loadShopBlocks();
  syncEbay();
  syncAmazon();
  syncOtto();
  if (Date.now() - lastCleanup < CLEANUP_MS) return;
  lastCleanup = Date.now();
  trackDhl();
  try {
    const n = await deleteStaleCarts(db, 30);
    if (n > 0) console.log(`[jobs] ${n} alte Warenkörbe gelöscht`);
    const w = await deleteStaleWishlists(db);
    if (w > 0) console.log(`[jobs] ${w} alte Gast-Merklisten gelöscht`);
    const ra = await deleteStaleRestockAlerts(db);
    if (ra > 0) console.log(`[jobs] ${ra} alte Einträge „Wieder da“ gelöscht`);
    const d = await deleteUnverifiedDomains(db);
    if (d > 0) console.log(`[jobs] ${d} unbestätigte Domains entfernt`);
    const c = await purgeConsentLog(db);
    if (c > 0) console.log(`[jobs] ${c} alte Cookie-Einwilligungen gelöscht`);
    // Chargen (M2): ab dem Tag nach dem MHD nicht mehr im Shop-Bestand
    const b = await refreshBatchExpiry(db);
    if (b > 0) console.log(`[jobs] ${b} Chargen nach MHD neu gezählt`);
    const nl = await deletePendingNewsletter(db);
    if (nl > 0) console.log(`[jobs] ${nl} unbestätigte Newsletter-Anmeldungen gelöscht`);
    await runBillingChecks();
  } catch (error) {
    console.error(
      "[jobs] Aufräumen fehlgeschlagen:",
      error instanceof Error ? error.message : error,
    );
  }
  // Zahlungserinnerungen bei Vorkasse (Phase O), eigener Versuch wie die Abos
  try {
    const r = await runPaymentReminders();
    if (r.reminded + r.cancelled > 0)
      console.log(
        `[jobs] Vorkasse: ${r.reminded} Zahlungserinnerungen, ${r.cancelled} automatisch storniert`,
      );
  } catch (error) {
    console.error(
      "[jobs] Zahlungserinnerungen fehlgeschlagen:",
      error instanceof Error ? error.message : error,
    );
  }
  // Mahnungen bei Kauf auf Rechnung (Phase O2)
  try {
    const n = await runDunning();
    if (n > 0) console.log(`[jobs] Kauf auf Rechnung: ${n} Mahnungen verschickt`);
  } catch (error) {
    console.error(
      "[jobs] Mahnlauf fehlgeschlagen:",
      error instanceof Error ? error.message : error,
    );
  }
  // Eigener Versuch: Ein Fehler der Abrechnung hält die Abos nicht auf (und umgekehrt)
  try {
    const abos = await runSubscriptionPlanner();
    if (
      abos.charges + abos.invoices + abos.reminders + abos.skipped + abos.retries + abos.synced >
      0
    ) {
      console.log(
        `[jobs] Abos: ${abos.reminders} Erinnerungen, ${abos.charges} Abbuchungen, ${abos.invoices} Rechnungen, ${abos.skipped} ausgefallen, ${abos.retries} neue Versuche, ${abos.paymentReminders} Zahlungserinnerungen, ${abos.synced} Status abgefragt`,
      );
    }
  } catch (error) {
    console.error(
      "[jobs] Abo-Planer fehlgeschlagen:",
      error instanceof Error ? error.message : error,
    );
  }
}

const RECONCILE_MS = 5 * 60 * 1000;
let lastReconcile = 0;

/** Alle fünf Minuten: offene PayPal-/Stripe-Zahlungen abgleichen (Kunde kam nicht zurück) */
async function reconcilePayments(): Promise<void> {
  if (Date.now() - lastReconcile < RECONCILE_MS) return;
  lastReconcile = Date.now();
  await reconcileOnlinePayments().catch((error) =>
    console.error(
      "[jobs] Abgleich PayPal/Stripe fehlgeschlagen:",
      error instanceof Error ? error.message : error,
    ),
  );
}

let trackingDhl = false;

/** Nebenher, damit die Pausen zwischen den DHL-Abfragen keine Jobs aufhalten */
function trackDhl(): void {
  if (trackingDhl) return;
  trackingDhl = true;
  runDhlTracking()
    .then((r) => {
      if (r.checked + r.failed > 0)
        console.log(
          `[jobs] DHL-Sendungsverfolgung: ${r.checked} abgefragt, ${r.delivered} zugestellt, ${r.failed} fehlgeschlagen`,
        );
    })
    .catch((error) =>
      console.error(
        "[jobs] DHL-Sendungsverfolgung fehlgeschlagen:",
        error instanceof Error ? error.message : error,
      ),
    )
    .finally(() => {
      trackingDhl = false;
    });
}

let loadingBlocks = false;

/** Bei jedem Durchgang nebenher: vorgemerkte Blöcke von Apps für den Shop holen (Sprint F3) */
function loadShopBlocks(): void {
  if (loadingBlocks) return;
  loadingBlocks = true;
  runShopBlocks()
    .catch((error) =>
      console.error(
        "[jobs] Shop-Blöcke fehlgeschlagen:",
        error instanceof Error ? error.message : error,
      ),
    )
    .finally(() => {
      loadingBlocks = false;
    });
}

const EBAY_MS = 5 * 60 * 1000;
let lastEbay = 0;
let syncingEbay = false;

/** Alle fünf Minuten nebenher: eBay-Abgleich (Phase N) – Bestand hin, Bestellungen her, Versand hin */
function syncEbay(): void {
  if (syncingEbay || Date.now() - lastEbay < EBAY_MS) return;
  syncingEbay = true;
  lastEbay = Date.now();
  runEbaySync()
    .then((r) => {
      if (r.pushed + r.imported + r.cancelled + r.reported > 0)
        console.log(
          `[jobs] eBay: ${r.pushed} Bestände, ${r.imported} Bestellungen neu, ${r.cancelled} storniert, ${r.reported} Versand gemeldet`,
        );
    })
    .catch((error) =>
      console.error(
        "[jobs] eBay-Abgleich fehlgeschlagen:",
        error instanceof Error ? error.message : error,
      ),
    )
    .finally(() => {
      syncingEbay = false;
    });
}

let lastAmazon = 0;
let syncingAmazon = false;

/** Alle fünf Minuten nebenher: Amazon-Abgleich (Phase N5–N7), wie bei eBay */
function syncAmazon(): void {
  if (syncingAmazon || Date.now() - lastAmazon < EBAY_MS) return;
  syncingAmazon = true;
  lastAmazon = Date.now();
  runAmazonSync()
    .then((r) => {
      if (r.pushed + r.imported + r.cancelled + r.reported > 0)
        console.log(
          `[jobs] Amazon: ${r.pushed} Bestände, ${r.imported} Bestellungen neu, ${r.cancelled} storniert, ${r.reported} Versand gemeldet`,
        );
    })
    .catch((error) =>
      console.error(
        "[jobs] Amazon-Abgleich fehlgeschlagen:",
        error instanceof Error ? error.message : error,
      ),
    )
    .finally(() => {
      syncingAmazon = false;
    });
}

let lastOtto = 0;
let syncingOtto = false;

/** Alle fünf Minuten nebenher: OTTO-Abgleich (Phase N8–N10), wie bei eBay und Amazon */
function syncOtto(): void {
  if (syncingOtto || Date.now() - lastOtto < EBAY_MS) return;
  syncingOtto = true;
  lastOtto = Date.now();
  runOttoSync()
    .then((r) => {
      if (r.accepted + r.pushed + r.imported + r.cancelled + r.reported > 0)
        console.log(
          `[jobs] OTTO: ${r.accepted} angenommen, ${r.pushed} Bestände, ${r.imported} Bestellungen neu, ${r.cancelled} storniert, ${r.reported} Versand gemeldet`,
        );
    })
    .catch((error) =>
      console.error(
        "[jobs] OTTO-Abgleich fehlgeschlagen:",
        error instanceof Error ? error.message : error,
      ),
    )
    .finally(() => {
      syncingOtto = false;
    });
}

async function handle(job: ClaimedJob): Promise<void> {
  try {
    await HANDLERS[job.type]!(job);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`[jobs] ${job.type} ${job.id} fehlgeschlagen:`, message);
    await withTenant(db, job.tenantId, (tx) =>
      finishJob(tx, job.id, { status: "failed", error: message }),
    ).catch(() => {});
  }
}

async function loop(): Promise<never> {
  for (;;) {
    let job: ClaimedJob | null = null;
    try {
      job = await claimJob(db, Object.keys(HANDLERS));
    } catch (error) {
      console.error(
        "[jobs] Abholen fehlgeschlagen:",
        error instanceof Error ? error.message : error,
      );
    }
    if (job) await handle(job);
    else {
      await cleanup();
      await new Promise((resolve) => setTimeout(resolve, IDLE_MS));
    }
  }
}

const state = globalThis as unknown as { wawisysWorker?: boolean };

/** Einmal pro Prozess starten (auch bei Hot-Reload im Dev-Server). */
export function startWorker(): void {
  if (state.wawisysWorker) return;
  state.wawisysWorker = true;
  void loop();
}
