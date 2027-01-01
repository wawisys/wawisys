"use server";

import path from "node:path";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import {
  approveRun,
  AutomationError,
  createManualRun,
  endSaleRun,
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
  weekCompanions,
  listMediaAssets,
  rescheduleRun,
  setCampaignBanner,
  setCampaignImage,
  setCampaignTemplate,
  campaignById,
  getMailServer,
  startOfferMail,
  stopOfferMail,
  PROMOTION_MAX_SELECTION,
  PROMOTION_TITLE_MAX,
  type ManualOfferInput,
  type PromotionScope,
} from "@wawisys/db";
import { BANNER_TEMPLATES } from "@wawisys/db/automat";
import { REMNANT_MAX_PERCENT, SLOW_MOVER_DAYS, SLOW_MOVER_MONTHS } from "@wawisys/db";
import { ImageError, removeImage, storeImage } from "@wawisys/media";
import { syncCampaignImages } from "@/lib/automat/banners";
import { offerContent, offerMailPreview } from "@/lib/automat/offer-mail";
import { sendViaServer } from "@/lib/mail-server";
import { textWriter } from "@/lib/automat/run";
import { STORAGE_ROOT, tenantDir } from "@/lib/storage";
import { themeImageDir } from "@/lib/design";
import { isOwnMediaPath, rememberUpload } from "@/lib/media-library";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/session";
import { PROMOTIONS } from "./links";

/* KI Automat (Sprint 3): Freigabe und Anhalten (Inhaber, Verwaltung), Einstellungen (Inhaber) */

export type AutomatState = { error?: string; saved?: string };

function done() {
  revalidatePath("/automat", "layout");
  revalidatePath(PROMOTIONS, "layout");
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

/** Kampagne eines offenen Laufs nach ID (Sprint M16: auch die zweite oder eine geplante) */
async function openCampaign(tenantId: string, id: FormDataEntryValue | null) {
  if (typeof id !== "string" || !z.uuid().safeParse(id).success) return null;
  const campaign = await withTenant(db, tenantId, (tx) => campaignById(tx, id));
  return campaign && OPEN_STATUSES.includes(campaign.runStatus) ? campaign : null;
}

const OPEN_STATUSES = ["prepared", "awaiting_approval", "approved", "live"];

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
  const campaign = await openCampaign(tenant.tenantId, form.get("campaignId"));
  if (!campaign) return { error: "Banner nicht gefunden." };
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

const scheduleSchema = z.object({
  runId: z.uuid({ message: "Lauf nicht gefunden." }),
  liveDay: z.iso.date({ message: "Bitte ein Startdatum wählen." }),
  liveHour: z.coerce
    .number({ message: "Bitte eine Uhrzeit wählen." })
    .int({ message: "Uhrzeit: volle Stunde von 0 bis 23." })
    .min(0, { message: "Uhrzeit: volle Stunde von 0 bis 23." })
    .max(23, { message: "Uhrzeit: volle Stunde von 0 bis 23." }),
  endsOn: z.iso.date({ message: "Bitte ein Enddatum wählen." }),
});

/** Termin von Hand (Sprint M16): Start und Ende eines Laufs, der noch nicht live ist */
export async function scheduleRunAction(
  _prev: AutomatState,
  form: FormData,
): Promise<AutomatState> {
  const { session, tenant } = await requirePermission("automations:approve");
  const parsed = scheduleSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Ungültige Eingabe." };
  const { runId, ...input } = parsed.data;
  try {
    await withTenant(db, tenant.tenantId, async (tx) => {
      await rescheduleRun(tx, tenant.tenantId, runId, input, session.user.id);
      // Schon freigegeben und Start jetzt: gleich live
      await advanceRuns(tx, tenant.tenantId);
    });
  } catch (error) {
    if (error instanceof AutomationError) return { error: error.message };
    throw error;
  }
  await renderImages(tenant.tenantId);
  done();
  return { saved: "Termin gespeichert." };
}

const ownBannerSchema = z.object({
  alt: z
    .string()
    .trim()
    .min(1, { message: "Bitte einen Alternativtext angeben: Was steht auf dem Banner?" })
    .max(300, { message: "Alternativtext: höchstens 300 Zeichen." }),
  pick: z.string().max(200).optional(),
});

/**
 * Fertiges Banner (Sprint M16, Inhaber): hochladen (landet in den Medien) oder aus den Medien
 * wählen; „remove“ = wieder das erzeugte Banner. Die Datei bleibt in der Medienbibliothek.
 */
export async function ownBannerAction(_prev: AutomatState, form: FormData): Promise<AutomatState> {
  const { session, tenant } = await requirePermission("automations:write");
  const campaign = await openCampaign(tenant.tenantId, form.get("campaignId"));
  if (!campaign) return { error: "Banner nicht gefunden." };
  try {
    if (form.get("remove") === "1") {
      await withTenant(db, tenant.tenantId, (tx) =>
        setCampaignBanner(tx, tenant.tenantId, campaign.id, null, session.user.id),
      );
    } else {
      const parsed = ownBannerSchema.safeParse({
        alt: form.get("alt") ?? "",
        pick: (form.get("pick") as string | null) || undefined,
      });
      if (!parsed.success)
        return { error: parsed.error.issues[0]?.message ?? "Ungültige Eingabe." };
      const file = form.get("image");
      let banner: { basePath: string; widths: number[]; width: number; height: number } | null =
        null;
      if (file instanceof File && file.size > 0) {
        const image = await storeImage(
          STORAGE_ROOT,
          themeImageDir(tenant.tenantId),
          Buffer.from(await file.arrayBuffer()),
        );
        await rememberUpload(tenant.tenantId, image, file.name);
        banner = image;
      } else if (parsed.data.pick) {
        if (!isOwnMediaPath(tenant.tenantId, parsed.data.pick))
          return { error: "Bild nicht in den Medien gefunden." };
        const asset = (await withTenant(db, tenant.tenantId, (tx) => listMediaAssets(tx))).find(
          (a) => a.basePath === parsed.data.pick,
        );
        if (!asset?.width || !asset.height || asset.widths.length === 0)
          return { error: "Von diesem Bild kennt wawisys die Maße nicht – bitte neu hochladen." };
        banner = {
          basePath: asset.basePath,
          widths: asset.widths,
          width: asset.width,
          height: asset.height,
        };
      } else if (campaign.ownBanner) {
        // Nur den Alternativtext ändern
        const { basePath, widths, width, height } = campaign.ownBanner;
        banner = { basePath, widths, width, height };
      } else return { error: "Bitte ein Bild hochladen oder aus den Medien wählen." };
      const chosen = banner;
      await withTenant(db, tenant.tenantId, (tx) =>
        setCampaignBanner(
          tx,
          tenant.tenantId,
          campaign.id,
          { ...chosen, alt: parsed.data.alt },
          session.user.id,
        ),
      );
    }
  } catch (error) {
    if (error instanceof ImageError || error instanceof AutomationError)
      return { error: error.message };
    throw error;
  }
  await renderImages(tenant.tenantId);
  done();
  revalidatePath("/medien");
  return {
    saved:
      form.get("remove") === "1"
        ? "Wieder das erzeugte Banner."
        : "Fertiges Banner gespeichert – Shop, Mail und Social zeigen es.",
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

/** „Rabatt beenden“ (Sprint M19): befristeter Rabatt sofort zu Ende, wieder der normale Preis */
export async function endSaleAction(_prev: AutomatState, form: FormData): Promise<AutomatState> {
  const { session, tenant } = await requirePermission("automations:approve");
  const parsed = z.object({ runId: z.uuid() }).safeParse({ runId: form.get("runId") });
  if (!parsed.success) return { error: "Lauf nicht gefunden." };
  try {
    await withTenant(db, tenant.tenantId, (tx) =>
      endSaleRun(tx, tenant.tenantId, parsed.data.runId, session.user.id),
    );
  } catch (error) {
    if (error instanceof AutomationError) return { error: error.message };
    throw error;
  }
  done();
  return { saved: "Rabatt beendet – im Shop gilt wieder der normale Preis." };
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

// ---------------------------------------------------------------- Angebot selbst anlegen (M18)

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Bitte ein Datum wählen.");
const manualSchema = z.object({
  kind: z.enum(
    ["mhd", "remnant", "sale"],
    "Bitte MHD-Charge, Restposten oder befristeten Rabatt wählen.",
  ),
  target: z.uuid("Bitte eine Charge bzw. einen Artikel wählen."),
  percent: z.coerce.number("Bitte einen Rabatt in Prozent eingeben.").int("Rabatt: ganze Prozent."),
  liveDay: day,
  liveHour: z.coerce.number().int().min(0).max(23),
  endsOn: day,
});

/**
 * Angebot selbst anlegen: Lauf gleich freigegeben, Banner wird erzeugt. Danach weiter zum
 * Banner-Reiter, damit ein fertiges Banner gleich hochgeladen werden kann.
 */
export async function createManualAction(
  _prev: AutomatState,
  form: FormData,
): Promise<AutomatState> {
  const { session, tenant } = await requirePermission("automations:write");
  const parsed = manualSchema.safeParse({
    kind: form.get("kind"),
    target: form.get("target"),
    percent: form.get("percent"),
    liveDay: form.get("liveDay"),
    liveHour: form.get("liveHour"),
    endsOn: form.get("endsOn"),
  });
  if (!parsed.success) return { error: parsed.error.issues[0]!.message };
  const { kind, target, percent, liveDay, liveHour, endsOn } = parsed.data;
  return createAndOpen(tenant.tenantId, session.user.id, {
    target: kind === "mhd" ? { kind, batchId: target } : { kind, productId: target },
    percent,
    liveDay,
    liveHour,
    endsOn,
  });
}

const promotionSchema = manualSchema.omit({ kind: true, target: true }).extend({
  scope: z
    .string()
    .regex(
      /^(selection|category:[0-9a-f-]{36}|brand:.{1,200})$/i,
      "Bitte Kategorie oder Marke wählen.",
    ),
  ids: z
    .array(z.uuid())
    .max(PROMOTION_MAX_SELECTION, `Höchstens ${PROMOTION_MAX_SELECTION} ausgewählte Artikel.`),
  title: z
    .string()
    .trim()
    .max(PROMOTION_TITLE_MAX, `Name der Aktion: höchstens ${PROMOTION_TITLE_MAX} Zeichen.`),
});

function promotionScope(scope: string, productIds: string[]): PromotionScope {
  if (scope.startsWith("category:"))
    return { by: "category", categoryId: scope.slice("category:".length) };
  if (scope.startsWith("brand:")) return { by: "brand", brand: scope.slice("brand:".length) };
  return { by: "selection", productIds };
}

/** Rabattaktion (Sprint M20): befristeter Rabatt auf eine Kategorie, Marke oder Auswahl */
export async function createPromotionAction(
  _prev: AutomatState,
  form: FormData,
): Promise<AutomatState> {
  const { session, tenant } = await requirePermission("automations:write");
  const parsed = promotionSchema.safeParse({
    scope: form.get("scope") ?? "",
    ids: form.getAll("id"),
    title: form.get("title") ?? "",
    percent: form.get("percent"),
    liveDay: form.get("liveDay"),
    liveHour: form.get("liveHour"),
    endsOn: form.get("endsOn"),
  });
  if (!parsed.success) return { error: parsed.error.issues[0]!.message };
  const { scope, ids, title, ...schedule } = parsed.data;
  return createAndOpen(tenant.tenantId, session.user.id, {
    target: { kind: "promotion", scope: promotionScope(scope, ids), title },
    ...schedule,
  });
}

/** Lauf anlegen, bei erreichter Startzeit gleich live, Bilder erzeugen, weiter zum Banner */
async function createAndOpen(
  tenantId: string,
  userId: string,
  input: ManualOfferInput,
): Promise<AutomatState> {
  let runId: string;
  try {
    runId = (await createManualRun(db, tenantId, textWriter(tenantId), input, userId)).id;
  } catch (error) {
    if (error instanceof AutomationError) return { error: error.message };
    throw error;
  }
  // Startzeit schon da: gleich live gehen
  await withTenant(db, tenantId, (tx) => advanceRuns(tx, tenantId));
  await renderImages(tenantId);
  done();
  const kind = input.target.kind;
  // Rabatte bleiben unter „Rabattaktionen“ (Len, 01.01.), sonst weiter zum Banner-Reiter
  redirect(
    kind === "sale" || kind === "promotion"
      ? `${PROMOTIONS}/${runId}?neu=1`
      : `/automat/banner?neu=1#banner-${runId}`,
  );
}
