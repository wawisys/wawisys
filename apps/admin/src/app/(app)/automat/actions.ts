"use server";

import path from "node:path";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import {
  approveRun,
  AutomationError,
  AUTOMATION_MODES,
  getAutomation,
  mhdWeeklyConfig,
  otherBatch,
  pauseAutomation,
  prepareRuns,
  rejectRun,
  resumeAutomation,
  saveAutomation,
  withTenant,
  advanceRuns,
  latestCampaign,
  weekCompanions,
  setCampaignImage,
  setCampaignTemplate,
  campaignById,
  getMailServer,
  startOfferMail,
  stopOfferMail,
} from "@wawisys/db";
import { BANNER_TEMPLATES } from "@wawisys/db/automat";
import { REMNANT_MAX_PERCENT, SLOW_MOVER_DAYS, SLOW_MOVER_MONTHS } from "@wawisys/db";
import { ImageError, removeImage, storeImage } from "@wawisys/media";
import { syncCampaignImages } from "@/lib/automat/banners";
import { offerContent, offerMailPreview } from "@/lib/automat/offer-mail";
import { sendViaServer } from "@/lib/mail-server";
import { textWriter } from "@/lib/automat/run";
import { STORAGE_ROOT, tenantDir } from "@/lib/storage";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/session";

/* KI Automat (Sprint 3): Freigabe und Anhalten (Inhaber, Verwaltung), Einstellungen (Inhaber) */

export type AutomatState = { error?: string; saved?: string };

function done() {
  revalidatePath("/automat", "layout");
  revalidatePath("/lager", "layout");
}

/** Bilder zum Banner gleich erzeugen; ein Fehler steht an der Kampagne, die Aktion gelingt trotzdem */
async function renderImages(tenantId: string) {
  try {
    await syncCampaignImages(tenantId);
  } catch (error) {
    console.error("[automat] Banner-Bilder:", error instanceof Error ? error.message : error);
  }
}

/** „Testlauf jetzt“: den Lauf dieser Woche sofort vorbereiten */
export async function testRunAction(_prev: AutomatState, _form: FormData): Promise<AutomatState> {
  const { session, tenant } = await requirePermission("automations:write");
  try {
    const runs = await prepareRuns(db, tenant.tenantId, textWriter(tenant.tenantId), {
      force: true,
      userId: session.user.id,
    });
    await renderImages(tenant.tenantId);
    done();
    const offered = runs.filter((r) => r.status !== "skipped");
    const remnant = offered.some((r) => r.kind === "remnant");
    const mhd = offered.some((r) => r.kind === "mhd");
    return {
      saved:
        offered.length === 0
          ? "Testlauf fertig – keine passende Charge und kein Restposten, diese Woche kein Angebot."
          : mhd && remnant
            ? "Testlauf fertig – MHD-Angebot und Restposten stehen unten."
            : remnant
              ? "Testlauf fertig – der Restposten steht unten."
              : "Testlauf fertig – der Vorschlag steht unten.",
    };
  } catch (error) {
    if (error instanceof AutomationError) return { error: error.message };
    throw error;
  }
}

const runSchema = z.object({ runId: z.uuid(), decision: z.enum(["approve", "reject"]) });

/** Freigeben oder ablehnen; ist die Live-Zeit schon da, geht das Angebot gleich live */
export async function decideRunAction(_prev: AutomatState, form: FormData): Promise<AutomatState> {
  const { session, tenant } = await requirePermission("automations:approve");
  const parsed = runSchema.safeParse({ runId: form.get("runId"), decision: form.get("decision") });
  if (!parsed.success) return { error: "Lauf nicht gefunden." };
  try {
    await withTenant(db, tenant.tenantId, async (tx) => {
      if (parsed.data.decision === "approve") {
        await approveRun(tx, tenant.tenantId, parsed.data.runId, session.user.id);
        await advanceRuns(tx, tenant.tenantId);
      } else await rejectRun(tx, tenant.tenantId, parsed.data.runId, session.user.id);
    });
  } catch (error) {
    if (error instanceof AutomationError) return { error: error.message };
    throw error;
  }
  done();
  return {
    saved:
      parsed.data.decision === "approve"
        ? "Freigegeben – das Angebot startet zur geplanten Zeit."
        : "Ausgesetzt – diese Woche kein Angebot.",
  };
}

/** „Alles anhalten“ (sofort) bzw. „Fortsetzen“ (nur Inhaber) */
export async function pauseAction(form: FormData): Promise<void> {
  const resume = form.get("resume") === "1";
  const { session, tenant } = await requirePermission(
    resume ? "automations:write" : "automations:approve",
  );
  await withTenant(db, tenant.tenantId, (tx) =>
    resume
      ? resumeAutomation(tx, tenant.tenantId, session.user.id)
      : pauseAutomation(tx, tenant.tenantId, session.user.id),
  );
  done();
}

const int = (label: string, min: number, max: number) =>
  z.coerce
    .number({ error: `${label}: ganze Zahl` })
    .int(`${label}: ganze Zahl`)
    .min(min, `${label}: mindestens ${min}`)
    .max(max, `${label}: höchstens ${max}`);

const settingsSchema = z.object({
  enabled: z.boolean(),
  mode: z.enum(AUTOMATION_MODES, { error: "Modus wählen" }),
  prepareDay: int("Wochentag", 1, 7),
  prepareHour: int("Uhrzeit", 0, 23),
  liveDay: int("Wochentag", 1, 7),
  liveHour: int("Uhrzeit", 0, 23),
  autoMail: z.boolean(),
  mailDay: int("Wochentag", 1, 7),
  mailHour: int("Uhrzeit", 0, 23),
  minQuantity: int("Mindestmenge", 1, 100000),
  minDays: int("Kleinste Restlaufzeit", 1, 3650),
  maxDays: int("Höchste Restlaufzeit", 1, 3650),
  endDays: int("Ende vor dem MHD", 0, 180),
  // Restposten (Sprint M15)
  remnantAuto: z.boolean(),
  remnantDays: int("Tage ohne Verkauf", SLOW_MOVER_DAYS.min, SLOW_MOVER_DAYS.max),
  remnantMonths: int("Reichweite in Monaten", SLOW_MOVER_MONTHS.min, SLOW_MOVER_MONTHS.max),
  remnantPercent: int("Rabatt für Restposten", 1, REMNANT_MAX_PERCENT),
});

export async function saveSettingsAction(
  _prev: AutomatState,
  form: FormData,
): Promise<AutomatState> {
  const { session, tenant } = await requirePermission("automations:write");
  const parsed = settingsSchema.safeParse({
    ...Object.fromEntries(form),
    enabled: form.get("enabled") === "on",
    autoMail: form.get("autoMail") === "on",
    remnantAuto: form.get("remnantAuto") === "on",
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Ungültige Eingabe." };
  const { enabled, mode, ...limits } = parsed.data;
  try {
    await withTenant(db, tenant.tenantId, async (tx) => {
      // Rabattstufen bleiben, wie sie sind (Vorgabe wie beim Angebot je Charge)
      const current = mhdWeeklyConfig((await getAutomation(tx, tenant.tenantId)).config);
      await saveAutomation(
        tx,
        tenant.tenantId,
        { enabled, mode, config: { ...current, ...limits } },
        session.user.id,
      );
    });
  } catch (error) {
    if (error instanceof AutomationError) return { error: error.message };
    throw error;
  }
  done();
  return { saved: "Gespeichert." };
}

const templateSchema = z.object({
  campaignId: z.uuid({ error: "Banner nicht gefunden." }),
  template: z.enum(BANNER_TEMPLATES, { error: "Bitte eine Vorlage wählen." }),
});

/** Vorlage des Banners (Inhaber): gilt für diesen Lauf und als Vorgabe für die nächsten */
export async function bannerTemplateAction(
  _prev: AutomatState,
  form: FormData,
): Promise<AutomatState> {
  const { session, tenant } = await requirePermission("automations:write");
  const parsed = templateSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Ungültige Eingabe." };
  try {
    await withTenant(db, tenant.tenantId, async (tx) => {
      await setCampaignTemplate(
        tx,
        tenant.tenantId,
        parsed.data.campaignId,
        parsed.data.template,
        session.user.id,
      );
      const automation = await getAutomation(tx, tenant.tenantId);
      const config = mhdWeeklyConfig(automation.config);
      if (config.bannerTemplate !== parsed.data.template)
        await saveAutomation(
          tx,
          tenant.tenantId,
          {
            enabled: automation.enabled,
            mode: automation.mode,
            config: { ...config, bannerTemplate: parsed.data.template },
          },
          session.user.id,
        );
    });
  } catch (error) {
    if (error instanceof AutomationError) return { error: error.message };
    throw error;
  }
  await renderImages(tenant.tenantId);
  done();
  return { saved: "Vorlage gespeichert – die Bilder sind neu erzeugt." };
}

/** Eigenes Bild statt des Produktfotos hochladen oder wieder entfernen (Inhaber) */
export async function bannerImageAction(
  _prev: AutomatState,
  form: FormData,
): Promise<AutomatState> {
  const { session, tenant } = await requirePermission("automations:write");
  const campaign = await withTenant(db, tenant.tenantId, (tx) => latestCampaign(tx));
  if (!campaign || campaign.id !== form.get("campaignId"))
    return { error: "Banner nicht gefunden." };
  const remove = form.get("remove") === "1";
  const file = form.get("image");
  if (!remove && (!(file instanceof File) || file.size === 0))
    return { error: "Bitte ein Bild wählen." };
  let stored: Awaited<ReturnType<typeof storeImage>> | null = null;
  try {
    if (!remove && file instanceof File)
      stored = await storeImage(
        STORAGE_ROOT,
        path.posix.join(tenantDir(tenant.tenantId), "campaigns", campaign.id),
        Buffer.from(await file.arrayBuffer()),
      );
    const before = await withTenant(db, tenant.tenantId, (tx) =>
      setCampaignImage(tx, tenant.tenantId, campaign.id, stored, session.user.id),
    );
    if (before) await removeImage(STORAGE_ROOT, before);
  } catch (error) {
    if (stored) await removeImage(STORAGE_ROOT, stored);
    if (error instanceof ImageError || error instanceof AutomationError)
      return { error: error.message };
    throw error;
  }
  await renderImages(tenant.tenantId);
  done();
  return {
    saved: remove
      ? "Wieder mit dem Produktfoto."
      : "Eigenes Bild gespeichert – die Bilder sind neu erzeugt.",
  };
}

/** „Andere Charge“ (Sprint 6): nächstbeste Charge für einen Vorschlag, der noch nicht live ist */
export async function otherBatchAction(_prev: AutomatState, form: FormData): Promise<AutomatState> {
  const { session, tenant } = await requirePermission("automations:approve");
  const parsed = z.object({ runId: z.uuid() }).safeParse({ runId: form.get("runId") });
  if (!parsed.success) return { error: "Lauf nicht gefunden." };
  try {
    const { run, removedImage } = await otherBatch(
      db,
      tenant.tenantId,
      parsed.data.runId,
      textWriter(tenant.tenantId),
      { userId: session.user.id },
    );
    if (removedImage) await removeImage(STORAGE_ROOT, removedImage).catch(() => undefined);
    await renderImages(tenant.tenantId);
    done();
    return { saved: `Neuer Vorschlag: ${run.decision?.productTitle ?? "andere Charge"}.` };
  } catch (error) {
    if (error instanceof AutomationError) return { error: error.message };
    throw error;
  }
}

const offerSchema = z.object({ campaignId: z.uuid({ message: "Angebot nicht gefunden." }) });

function mailDone() {
  revalidatePath("/automat", "layout");
  revalidatePath("/kunden/newsletter", "layout");
}

/** Testmail an mich: die Angebotsmail mit dem Preis von heute über den eigenen Server */
export async function offerTestMailAction(
  _prev: AutomatState,
  form: FormData,
): Promise<AutomatState> {
  const { session, tenant } = await requirePermission("automations:approve");
  const parsed = offerSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Ungültige Eingabe." };
  const data = await withTenant(db, tenant.tenantId, async (tx) => {
    const campaign = await campaignById(tx, parsed.data.campaignId);
    return {
      server: await getMailServer(tx),
      mail: campaign ? await offerMailPreview(tx, campaign) : null,
    };
  });
  if (!data.mail) return { error: "Angebot nicht gefunden." };
  if (!data.server?.verifiedAt)
    return {
      error: "Erst den eigenen Mailserver einrichten und prüfen (Einstellungen → E-Mail-Versand).",
    };
  try {
    await sendViaServer(data.server, {
      to: session.user.email,
      replyTo: data.mail.replyTo ?? undefined,
      subject: `[Test] ${data.mail.subject}`,
      html: data.mail.html,
      text: data.mail.text,
    });
  } catch (error) {
    return {
      error: `Testmail ging nicht raus: ${error instanceof Error ? error.message : String(error)}`,
    };
  }
  return { saved: `Testmail an ${session.user.email} verschickt.` };
}

/** Angebotsmail an die Abonnenten senden (Freigabe durch einen Menschen, Sprint 5) */
export async function startOfferMailAction(
  _prev: AutomatState,
  form: FormData,
): Promise<AutomatState> {
  const { session, tenant } = await requirePermission("automations:approve");
  const parsed = offerSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Ungültige Eingabe." };
  let count: number;
  try {
    count = await withTenant(db, tenant.tenantId, async (tx) => {
      const campaign = await campaignById(tx, parsed.data.campaignId);
      if (!campaign) throw new AutomationError("Angebot nicht gefunden.");
      return startOfferMail(
        tx,
        tenant.tenantId,
        campaign.id,
        offerContent(campaign, await weekCompanions(tx, campaign)),
        session.user.id,
      );
    });
  } catch (error) {
    if (error instanceof AutomationError) return { error: error.message };
    throw error;
  }
  mailDone();
  return { saved: `Angebotsmail gestartet – geht an ${count} Abonnenten.` };
}

const stopSchema = z.object({ newsletterId: z.uuid({ message: "Mail nicht gefunden." }) });

/** Laufende Angebotsmail stoppen; offene Empfänger bekommen sie nicht mehr */
export async function stopOfferMailAction(
  _prev: AutomatState,
  form: FormData,
): Promise<AutomatState> {
  const { session, tenant } = await requirePermission("automations:approve");
  const parsed = stopSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Ungültige Eingabe." };
  const stopped = await withTenant(db, tenant.tenantId, (tx) =>
    stopOfferMail(
      tx,
      tenant.tenantId,
      parsed.data.newsletterId,
      "von Hand gestoppt",
      session.user.id,
    ),
  );
  mailDone();
  return stopped ? { saved: "Angebotsmail gestoppt." } : { error: "Die Mail läuft nicht mehr." };
}
