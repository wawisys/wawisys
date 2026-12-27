"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import {
  approveRun,
  AutomationError,
  AUTOMATION_MODES,
  getAutomation,
  mhdWeeklyConfig,
  pauseAutomation,
  prepareRun,
  rejectRun,
  resumeAutomation,
  saveAutomation,
  withTenant,
  advanceRuns,
} from "@wawisys/db";
import { textWriter } from "@/lib/automat/run";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/session";

/* KI Automat (Sprint 3): Freigabe und Anhalten (Inhaber, Verwaltung), Einstellungen (Inhaber) */

export type AutomatState = { error?: string; saved?: string };

function done() {
  revalidatePath("/automat", "layout");
  revalidatePath("/lager", "layout");
}

/** „Testlauf jetzt“: den Lauf dieser Woche sofort vorbereiten */
export async function testRunAction(_prev: AutomatState, _form: FormData): Promise<AutomatState> {
  const { session, tenant } = await requirePermission("automations:write");
  try {
    const run = await prepareRun(db, tenant.tenantId, textWriter(tenant.tenantId), {
      force: true,
      userId: session.user.id,
    });
    done();
    return {
      saved:
        run?.status === "skipped"
          ? "Testlauf fertig – keine passende Charge, diese Woche kein Angebot."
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
        : "Abgelehnt – diese Woche kein Angebot.",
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
  minQuantity: int("Mindestmenge", 1, 100000),
  minDays: int("Kleinste Restlaufzeit", 1, 3650),
  maxDays: int("Höchste Restlaufzeit", 1, 3650),
  endDays: int("Ende vor dem MHD", 0, 180),
});

export async function saveSettingsAction(
  _prev: AutomatState,
  form: FormData,
): Promise<AutomatState> {
  const { session, tenant } = await requirePermission("automations:write");
  const parsed = settingsSchema.safeParse({
    ...Object.fromEntries(form),
    enabled: form.get("enabled") === "on",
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
