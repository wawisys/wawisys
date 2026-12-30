"use server";

import path from "node:path";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import {
  ContentError,
  deleteContentPage,
  saveContentPage,
  setContentStatus,
  setMediaAlt,
  withTenant,
} from "@wawisys/db";
import { ImageError, pickWidth, storeImage } from "@wawisys/media";
import type { BulkState } from "@/components/bulk-bar";
import { db } from "@/lib/db";
import { rememberUpload } from "@/lib/media-library";
import { requirePermission } from "@/lib/session";
import { STORAGE_ROOT, tenantDir } from "@/lib/storage";

/* Seiten und Blog (Phase U, U3) – Recht shop:design wie „Shop gestalten“ */

export interface ContentState {
  error?: string;
  notice?: string;
  /** Nach dem Hochladen: Zeile fürs Textfeld */
  snippet?: string;
}

const schema = z.object({
  kind: z.enum(["page", "post"], "Bitte Seite oder Beitrag wählen."),
  title: z.string().trim().min(1, "Bitte einen Titel angeben.").max(120, "Höchstens 120 Zeichen."),
  slug: z
    .string()
    .trim()
    .max(80, "Adresse: höchstens 80 Zeichen.")
    .regex(/^[a-z0-9-]*$/, "Adresse: nur a–z, 0–9 und Bindestriche."),
  body: z.string().max(100_000, "Der Text ist zu lang."),
  excerpt: z.string().trim().max(300, "Kurzbeschreibung: höchstens 300 Zeichen."),
  status: z.enum(["draft", "published"]),
});

export async function saveContentAction(
  _prev: ContentState,
  form: FormData,
): Promise<ContentState> {
  const { tenant } = await requirePermission("shop:design");
  const parsed = schema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0]!.message };
  const id = z.uuid().safeParse(form.get("id"));
  let savedId: string;
  try {
    const page = await withTenant(db, tenant.tenantId, (tx) =>
      saveContentPage(tx, tenant.tenantId, parsed.data, id.success ? id.data : null),
    );
    savedId = page.id;
  } catch (error) {
    if (error instanceof ContentError) return { error: error.message };
    throw error;
  }
  revalidatePath("/inhalte");
  if (!id.success) redirect(`/inhalte/${savedId}?gespeichert=1`);
  revalidatePath(`/inhalte/${savedId}`);
  return {
    notice:
      parsed.data.status === "published"
        ? "Gespeichert und im Shop sichtbar."
        : "Als Entwurf gespeichert.",
  };
}

export async function deleteContentAction(form: FormData): Promise<void> {
  const { tenant } = await requirePermission("shop:design");
  const id = z.uuid().safeParse(form.get("id"));
  if (id.success) await withTenant(db, tenant.tenantId, (tx) => deleteContentPage(tx, id.data));
  revalidatePath("/inhalte");
  redirect("/inhalte");
}

/** Bild hochladen – Antwort ist die Zeile ![…](/media/…) zum Einfügen */
export async function uploadContentImageAction(
  _prev: ContentState,
  form: FormData,
): Promise<ContentState> {
  const { tenant } = await requirePermission("shop:design");
  const file = form.get("image");
  if (!(file instanceof File) || file.size === 0) return { error: "Bitte ein Bild wählen." };
  try {
    const image = await storeImage(
      STORAGE_ROOT,
      path.posix.join(tenantDir(tenant.tenantId), "content"),
      Buffer.from(await file.arrayBuffer()),
    );
    const alt = String(form.get("alt") ?? "")
      .trim()
      .replace(/[[\]()]/g, "")
      .slice(0, 120);
    await rememberUpload(tenant.tenantId, image, file.name);
    if (alt)
      await withTenant(db, tenant.tenantId, (tx) =>
        setMediaAlt(tx, tenant.tenantId, image.basePath, alt),
      );
    return {
      snippet: `![${alt}](/media/${image.basePath}-${pickWidth(image, 1200)}.webp)`,
      notice: "Bild hochgeladen – die Zeile steht unten im Text.",
    };
  } catch (error) {
    if (error instanceof ImageError) return { error: error.message };
    throw error;
  }
}

const bulkSchema = z.object({
  intent: z.enum(["publish", "draft"], "Unbekannte Aktion."),
  ids: z
    .array(z.uuid())
    .min(1, "Bitte zuerst Seiten auswählen.")
    .max(1000, "Höchstens 1000 auf einmal."),
});

/** Mehrere Seiten oder Beiträge auf einmal veröffentlichen oder zurück in den Entwurf */
export async function bulkContentAction(_prev: BulkState, form: FormData): Promise<BulkState> {
  const { tenant } = await requirePermission("shop:design");
  const parsed = bulkSchema.safeParse({ intent: form.get("intent"), ids: form.getAll("id") });
  if (!parsed.success) return { error: parsed.error.issues[0]!.message };
  const status = parsed.data.intent === "publish" ? "published" : "draft";
  const { changed, skipped } = await withTenant(db, tenant.tenantId, (tx) =>
    setContentStatus(tx, parsed.data.ids, status),
  );
  revalidatePath("/inhalte");
  const done =
    status === "published"
      ? `${changed} veröffentlicht.`
      : `${changed} zurück in den Entwurf gesetzt.`;
  return {
    notice:
      skipped > 0
        ? `${done} ${skipped} Rechtsseite${skipped === 1 ? "" : "n"} aus dem Umzug übersprungen – Rechtstexte gehören unter Einstellungen → Rechtstexte.`
        : done,
  };
}
