"use server";

import { rm } from "node:fs/promises";
import path from "node:path";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import {
  blockTenant,
  blockUser,
  OPERATOR_REFUSALS,
  operatorDeleteTenant,
  operatorDeleteUser,
  operatorTenants,
  operatorUsers,
  resumeAfterBlock,
  setTenantPlan,
  unblockTenant,
  unblockUser,
  withTenant,
} from "@wawisys/db";
import { db } from "@/lib/db";
import { escapeHtml, sendMail } from "@/lib/mail";
import { requireOperator } from "@/lib/operator";
import { STORAGE_ROOT, tenantDir } from "@/lib/storage";
import type { FormState } from "../(auth)/actions";

/*
 * Betreiber-Aktionen (Sprint B). Jede prüft requireOperator; die Datenbank prüft die Person noch
 * einmal und schreibt das Betreiber-Protokoll.
 */

const reasonSchema = z
  .string()
  .trim()
  .min(3, "Bitte einen Grund angeben (wird dem Inhaber mitgeteilt).")
  .max(500, "Der Grund ist zu lang (höchstens 500 Zeichen).");
const idSchema = z.uuid("Unbekannte Firma.");

async function tenantFor(actorId: string, id: string) {
  const [t] = await operatorTenants(db, actorId, { tenantId: id, limit: 1 });
  return t ?? null;
}

/** Mail an den Inhaber über Sperre/Entsperrung – Fehler beim Versand halten nichts auf */
async function notifyOwner(to: string | null, subject: string, lines: string[]) {
  if (!to) return;
  const text = [
    "Hallo,",
    "",
    ...lines,
    "",
    "Bei Fragen antworte einfach auf diese Mail.",
    "",
    "wawisys",
  ].join("\n");
  const html = `<!doctype html><html lang="de"><body style="font-family:system-ui,sans-serif;line-height:1.5">${[
    "Hallo,",
    ...lines,
    "Bei Fragen antworte einfach auf diese Mail.",
    "wawisys",
  ]
    .map((l) => `<p>${escapeHtml(l)}</p>`)
    .join("")}</body></html>`;
  // Nur Art und SMTP-Code loggen – das Fehlerobjekt von nodemailer enthält die Empfängeradresse
  await sendMail({ to, subject, text, html, replyTo: "hello@wawisys.com" }).catch(
    (error: unknown) => {
      const code = (error as { responseCode?: unknown } | null)?.responseCode;
      console.error(
        "[betrieb] Mail an den Inhaber fehlgeschlagen:",
        error instanceof Error ? error.name : "Fehler",
        code ?? "",
      );
    },
  );
}

export async function blockTenantAction(_prev: FormState, form: FormData): Promise<FormState> {
  const session = await requireOperator();
  const id = idSchema.safeParse(form.get("id"));
  const reason = reasonSchema.safeParse(form.get("reason"));
  if (!id.success) return { error: "Unbekannte Firma." };
  if (!reason.success) return { error: reason.error.issues[0]!.message };
  const tenant = await tenantFor(session.user.id, id.data);
  const refusal = await blockTenant(db, session.user.id, id.data, reason.data);
  if (refusal) return { error: OPERATOR_REFUSALS[refusal] };
  await notifyOwner(tenant?.ownerEmail ?? null, `Deine Firma „${tenant?.name}“ ist gesperrt`, [
    `wir haben deine Firma „${tenant?.name}“ bei wawisys gesperrt.`,
    `Grund: ${reason.data}`,
    "Solange die Sperre dauert, ist dein Shop nicht erreichbar, die Anmeldung im Admin zeigt nur diesen Hinweis, API-Schlüssel und Claude ruhen. Abos deiner Kunden ruhen ebenfalls – es wird nichts abgebucht und nichts geliefert. Deine Daten bleiben erhalten.",
  ]);
  revalidatePath("/betrieb", "layout");
  redirect(`/betrieb/firmen/${id.data}?hinweis=gesperrt`);
}

export async function unblockTenantAction(_prev: FormState, form: FormData): Promise<FormState> {
  const session = await requireOperator();
  const id = idSchema.safeParse(form.get("id"));
  if (!id.success) return { error: "Unbekannte Firma." };
  const refusal = await unblockTenant(db, session.user.id, id.data);
  if (refusal) return { error: OPERATOR_REFUSALS[refusal] };
  // Abos, die während der Sperre fällig waren, laufen ab jetzt im Takt weiter (ohne Nachbuchung)
  const resumed = await withTenant(db, id.data, (tx) => resumeAfterBlock(tx, id.data));
  const tenant = await tenantFor(session.user.id, id.data);
  await notifyOwner(tenant?.ownerEmail ?? null, `Deine Firma „${tenant?.name}“ ist wieder frei`, [
    `die Sperre deiner Firma „${tenant?.name}“ bei wawisys ist aufgehoben.`,
    "Dein Shop ist wieder erreichbar, und du kannst dich wie gewohnt im Admin anmelden.",
    resumed > 0
      ? `${resumed === 1 ? "Ein Abo" : `${resumed} Abos`} deiner Kunden ${resumed === 1 ? "läuft" : "laufen"} ab heute im gewohnten Takt weiter. Lieferungen, die während der Sperre fällig waren, entfallen und wurden nicht abgebucht – bitte informiere die betroffenen Kunden.`
      : "Abos deiner Kunden laufen im gewohnten Takt weiter.",
  ]);
  revalidatePath("/betrieb", "layout");
  redirect(`/betrieb/firmen/${id.data}?hinweis=entsperrt&abos=${resumed}`);
}

export async function deleteTenantAction(_prev: FormState, form: FormData): Promise<FormState> {
  const session = await requireOperator();
  const id = idSchema.safeParse(form.get("id"));
  if (!id.success) return { error: "Unbekannte Firma." };
  const tenant = await tenantFor(session.user.id, id.data);
  if (!tenant) return { error: OPERATOR_REFUSALS.not_found };
  if (String(form.get("confirm") ?? "").trim() !== tenant.name)
    return { error: `Bitte tippe zur Bestätigung „${tenant.name}“ genau so ein.` };
  const refusal = await operatorDeleteTenant(db, session.user.id, id.data);
  if (refusal) return { error: OPERATOR_REFUSALS[refusal] };
  for (const dir of [
    tenantDir(id.data),
    path.posix.join("invoices", id.data),
    path.posix.join("archive", id.data),
  ]) {
    await rm(path.join(STORAGE_ROOT, dir), { recursive: true, force: true }).catch((error) =>
      console.error("Dateien der gelöschten Firma bleiben liegen", dir, error),
    );
  }
  revalidatePath("/betrieb", "layout");
  redirect("/betrieb");
}

const planSchema = z.enum(["free", "internal"], { error: "Unbekannter Tarif." });

/** Firma intern führen (kostenlos, ohne Abo) oder zurück – z. B. für eigene Shops von wawisys */
export async function setTenantPlanAction(_prev: FormState, form: FormData): Promise<FormState> {
  const session = await requireOperator();
  const id = idSchema.safeParse(form.get("id"));
  const plan = planSchema.safeParse(form.get("plan"));
  const reason = z
    .string()
    .trim()
    .min(3, "Bitte einen Grund angeben (steht im Protokoll).")
    .max(500, "Der Grund ist zu lang (höchstens 500 Zeichen).")
    .safeParse(form.get("reason"));
  if (!id.success) return { error: "Unbekannte Firma." };
  if (!plan.success) return { error: plan.error.issues[0]!.message };
  if (!reason.success) return { error: reason.error.issues[0]!.message };
  const refusal = await setTenantPlan(db, session.user.id, id.data, plan.data, reason.data);
  if (refusal) return { error: OPERATOR_REFUSALS[refusal] };
  revalidatePath("/betrieb", "layout");
  redirect(`/betrieb/firmen/${id.data}?hinweis=${plan.data === "internal" ? "intern" : "extern"}`);
}

const userIdSchema = z.string().min(1, "Unbekannte Person.").max(100);

export async function blockUserAction(_prev: FormState, form: FormData): Promise<FormState> {
  const session = await requireOperator();
  const id = userIdSchema.safeParse(form.get("id"));
  const reason = reasonSchema.safeParse(form.get("reason"));
  if (!id.success) return { error: "Unbekannte Person." };
  if (!reason.success) return { error: reason.error.issues[0]!.message };
  const refusal = await blockUser(db, session.user.id, id.data, reason.data);
  if (refusal) return { error: OPERATOR_REFUSALS[refusal] };
  revalidatePath("/betrieb", "layout");
  redirect(`/betrieb/personen?q=${encodeURIComponent(id.data)}&hinweis=gesperrt`);
}

export async function unblockUserAction(_prev: FormState, form: FormData): Promise<FormState> {
  const session = await requireOperator();
  const id = userIdSchema.safeParse(form.get("id"));
  if (!id.success) return { error: "Unbekannte Person." };
  const refusal = await unblockUser(db, session.user.id, id.data);
  if (refusal) return { error: OPERATOR_REFUSALS[refusal] };
  revalidatePath("/betrieb", "layout");
  redirect(`/betrieb/personen?q=${encodeURIComponent(id.data)}&hinweis=entsperrt`);
}

export async function deleteUserAction(_prev: FormState, form: FormData): Promise<FormState> {
  const session = await requireOperator();
  const id = userIdSchema.safeParse(form.get("id"));
  if (!id.success) return { error: "Unbekannte Person." };
  const [person] = (await operatorUsers(db, session.user.id, { search: id.data })).filter(
    (u) => u.userId === id.data,
  );
  if (!person) return { error: OPERATOR_REFUSALS.not_found };
  if (
    String(form.get("confirm") ?? "")
      .trim()
      .toLowerCase() !== person.email.toLowerCase()
  )
    return { error: `Bitte tippe zur Bestätigung „${person.email}“ ein.` };
  const refusal = await operatorDeleteUser(db, session.user.id, id.data);
  if (refusal) return { error: OPERATOR_REFUSALS[refusal] };
  revalidatePath("/betrieb", "layout");
  redirect("/betrieb/personen?hinweis=geloescht");
}
