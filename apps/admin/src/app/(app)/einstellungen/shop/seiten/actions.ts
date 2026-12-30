"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import {
  ContentError,
  createPreviewToken,
  getContentPage,
  DesignError,
  DraftConflictError,
  getDesign,
  pickProducts,
  saveDraft,
  withTenant,
} from "@wawisys/db";
import {
  newSection,
  TEXT_SECTION_MAX,
  type ImageValue,
  type SectionInstance,
} from "@wawisys/db/sections";
import { ImageError, storeImage } from "@wawisys/media";
import { db } from "@/lib/db";
import { pickHeroImage, themeImageDir } from "@/lib/design";
import {
  checkTemplate,
  pageSaveSchema,
  stampDate,
  TARGET_PLACE,
  type FixedTarget,
} from "@/lib/page-input";
import { createLandingPage, saveTemplate } from "@/lib/page-save";
import { rememberUpload } from "@/lib/media-library";
import { requirePermission } from "@/lib/session";
import { STORAGE_ROOT } from "@/lib/storage";
import { shopUrl } from "@/lib/urls";

/*
 * Seiten-Editor (Phase W). Alles schreibt nur in den Entwurf; veröffentlicht wird wie bisher unter
 * „Shop gestalten“. Recht `shop:design`.
 */

const EDITOR_PATH = "/einstellungen/shop/seiten";

type Result<T> = ({ ok: true } & T) | { ok: false; error: string; conflict?: boolean };

/**
 * Editor öffnen: Ohne offenen Entwurf wird einer aus dem veröffentlichten Design angelegt – die
 * Vorschau im Editor zeigt immer den Entwurf. Dazu ein frisches Vorschau-Token (24 h).
 */
export async function startEditorAction(): Promise<
  Result<{ base: string; token: string; stamp: string }>
> {
  const { session, tenant } = await requirePermission("shop:design");
  return withTenant(db, tenant.tenantId, async (tx) => {
    const design = await getDesign(tx);
    if (!design) return { ok: false, error: "Kein Shop gefunden." };
    if (!design.draft) await saveDraft(tx, design.shopId, design.live, { by: session.user.name });
    const { token } = await createPreviewToken(tx, design.shopId);
    const stamp = (await getDesign(tx))?.draftUpdatedAt?.toISOString() ?? "";
    return { ok: true, base: shopUrl(design.slug), token, stamp };
  });
}

export async function savePageAction(
  input: unknown,
): Promise<Result<{ stamp: string; sections: SectionInstance[] }>> {
  const { session, tenant } = await requirePermission("shop:design");
  const parsed = pageSaveSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Ungültig." };
  const { target, stamp } = parsed.data;
  const place = target in TARGET_PLACE ? TARGET_PLACE[target as FixedTarget] : "main";
  const checked = checkTemplate(parsed.data.sections, themeImageDir(tenant.tenantId), place);
  if (!checked.ok) return checked;
  try {
    return await withTenant(db, tenant.tenantId, async (tx) => {
      const saved = await saveTemplate(tx, target, checked.sections, {
        by: session.user.name,
        expected: stampDate(stamp),
      });
      if (!saved) return { ok: false as const, error: "Seite nicht gefunden." };
      return { ok: true as const, stamp: saved.stamp, sections: checked.sections };
    });
  } catch (error) {
    if (error instanceof DraftConflictError) {
      return {
        ok: false,
        conflict: true,
        error: "Der Entwurf wurde inzwischen woanders geändert. Bitte die Seite neu laden.",
      };
    }
    if (error instanceof DesignError || error instanceof ContentError)
      return { ok: false, error: error.message };
    throw error;
  } finally {
    revalidatePath("/einstellungen/shop");
  }
}

/** Neues Bild hochladen (wie das Bannerbild: geprüft und in Größen umgerechnet) */
export async function uploadSectionImageAction(
  form: FormData,
): Promise<Result<{ image: ImageValue }>> {
  const { tenant } = await requirePermission("shop:design");
  const file = form.get("file");
  if (!(file instanceof File) || file.size === 0)
    return { ok: false, error: "Bitte ein Bild wählen." };
  try {
    const image = await storeImage(
      STORAGE_ROOT,
      themeImageDir(tenant.tenantId),
      Buffer.from(await file.arrayBuffer()),
    );
    await rememberUpload(tenant.tenantId, image, file.name);
    return { ok: true, image };
  } catch (error) {
    if (error instanceof ImageError) return { ok: false, error: error.message };
    throw error;
  }
}

/** Vorhandenes Bild wählen (Designs oder Artikel – Artikelbilder werden kopiert) */
export async function pickSectionImageAction(id: unknown): Promise<Result<{ image: ImageValue }>> {
  const { tenant } = await requirePermission("shop:design");
  const parsed = z.string().max(120).safeParse(id);
  if (!parsed.success) return { ok: false, error: "Unbekanntes Bild." };
  const design = await withTenant(db, tenant.tenantId, (tx) => getDesign(tx));
  if (!design) return { ok: false, error: "Kein Shop gefunden." };
  const image = await pickHeroImage(tenant.tenantId, design.shopId, parsed.data);
  return image ? { ok: true, image } : { ok: false, error: "Unbekanntes Bild." };
}

const findSchema = z.union([
  z.object({ q: z.string().max(100) }),
  z.object({ ids: z.array(z.uuid()).max(50) }),
]);

/** Artikel für Auswahl- und Linkfelder: Suche im Titel oder Namen gewählter IDs */
export async function findProductsAction(
  query: unknown,
): Promise<Result<{ products: { id: string; title: string; slug: string; active: boolean }[] }>> {
  const { tenant } = await requirePermission("shop:design");
  const parsed = findSchema.safeParse(query);
  if (!parsed.success) return { ok: false, error: "Ungültige Suche." };
  const products = await withTenant(db, tenant.tenantId, (tx) => pickProducts(tx, parsed.data));
  return { ok: true, products };
}

/** Textseite mit Abschnitten gestalten: Start mit einem Textblock aus ihrem bisherigen Text */
export async function convertPageAction(pageId: unknown): Promise<void> {
  const { session, tenant } = await requirePermission("shop:design");
  const id = z.uuid().safeParse(pageId);
  if (!id.success) redirect(EDITOR_PATH);
  await withTenant(db, tenant.tenantId, async (tx) => {
    const page = await getContentPage(tx, id.data);
    if (!page) return;
    const text = newSection("text", "text-1");
    text.settings = { title: "", text: page.body.slice(0, TEXT_SECTION_MAX) };
    await saveTemplate(tx, page.id, [text], { by: session.user.name });
  });
  redirect(`${EDITOR_PATH}?seite=${id.data}`);
}

/** Abschnitte einer Landingpage entfernen – sie zeigt wieder ihren Text (nach Veröffentlichen) */
export async function revertPageAction(pageId: unknown): Promise<void> {
  const { session, tenant } = await requirePermission("shop:design");
  const id = z.uuid().safeParse(pageId);
  if (!id.success) redirect(EDITOR_PATH);
  await withTenant(db, tenant.tenantId, (tx) =>
    saveTemplate(tx, id.data, null, { by: session.user.name }),
  );
  redirect(`${EDITOR_PATH}?seite=${id.data}`);
}

const createSchema = z.string().trim().min(1, "Bitte einen Titel eingeben.").max(120);

/** Neue Landingpage: Inhaltsseite als Entwurf und eine Vorlage mit Banner und Textblock */
export async function createLandingPageAction(title: unknown): Promise<Result<object>> {
  const { session, tenant } = await requirePermission("shop:design");
  const parsed = createSchema.safeParse(title);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Ungültig." };
  let pageId = "";
  try {
    const page = await withTenant(db, tenant.tenantId, (tx) =>
      createLandingPage(tx, tenant.tenantId, parsed.data, null, { by: session.user.name }),
    );
    pageId = page.id;
  } catch (error) {
    if (error instanceof ContentError || error instanceof DesignError)
      return { ok: false, error: error.message };
    throw error;
  }
  redirect(`${EDITOR_PATH}?seite=${pageId}`);
}
