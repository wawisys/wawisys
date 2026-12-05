"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import {
  createPreviewToken,
  DesignError,
  DraftConflictError,
  discardDraft,
  getDesign,
  publishDraft,
  restoreVersion,
  saveDraft,
  withTenant,
  type ShopTheme,
} from "@wawisys/db";
import { ImageError, removeImage, storeImage } from "@wawisys/media";
import type { FormState } from "../../../(auth)/actions";
import { db } from "@/lib/db";
import { FontError, removeFont, storeFont } from "@/lib/custom-font";
import { importDesign, ImportError } from "@/lib/design-import-run";
import { dropIfUnused, previewUrl, themeImageDir } from "@/lib/design";
import { limitsOf } from "@/lib/plan";
import { requirePermission } from "@/lib/session";
import { STORAGE_ROOT } from "@/lib/storage";
import { applyThemeInput } from "@/lib/theme-input";

/*
 * Shop gestalten (Phase G): Speichern schreibt nur den Entwurf, live wird er mit „Veröffentlichen“.
 * Recht `shop:design` (Inhaber, Verwaltung). Bannerbilder werden erst gelöscht, wenn kein Design
 * – live, Entwurf oder Version – sie mehr nutzt.
 */
const PATH = "/einstellungen/shop";

function formInput(form: FormData) {
  const text = (name: string) => String(form.get(name) ?? "");
  let sections: unknown;
  try {
    sections = JSON.parse(text("sections"));
  } catch {
    sections = undefined;
  }
  return {
    brandColor: text("brandColor"),
    surfaceColor: text("surfaceColor"),
    fontPair: text("fontPair"),
    homeLayout: text("homeLayout"),
    productLayout: text("productLayout"),
    radius: text("radius"),
    spacing: text("spacing"),
    sections,
    heroTitle: text("heroTitle"),
    heroText: text("heroText"),
    heroCta: text("heroCta"),
    usps: [text("usp1"), text("usp2"), text("usp3")],
    textBlock: { title: text("textTitle"), text: text("textBody") },
    // Theme v3 nur, wenn das Formular den Bereich zeigt (Tarif Shop und Team)
    ...(form.get("adv") === "1" ? { advanced: advancedInput(form) } : {}),
  };
}

/** Felder „adv.…“ des Bereichs „Erweiterte Gestaltung“ → Eingabe für advancedInputSchema */
function advancedInput(form: FormData) {
  const text = (name: string) => String(form.get(`adv.${name}`) ?? "");
  const on = (name: string) => form.get(`adv.${name}`) === "on";
  const optional = (name: string) => (on(`${name}.on`) ? text(name) : null);
  const colors = Object.fromEntries(
    ["background", "card", "text", "muted", "border", "header", "footer"].map((key) => [
      key,
      optional(`colors.${key}`),
    ]),
  );
  const font = (name: string) => text(name) || null;
  return {
    colors,
    headingFont: font("headingFont"),
    bodyFont: font("bodyFont"),
    typeScale: text("typeScale"),
    headingWeight: text("headingWeight"),
    headingTracking: text("headingTracking"),
    headingUppercase: on("headingUppercase"),
    button: {
      style: text("button.style"),
      shadow: on("button.shadow"),
      uppercase: on("button.uppercase"),
    },
    card: { border: on("card.border"), shadow: text("card.shadow") },
    tileAspect: text("tileAspect"),
    header: { logo: text("header.logo"), transparent: on("header.transparent") },
    hero: {
      height: text("hero.height"),
      overlay: on("hero.overlay.on") ? Number(text("hero.overlay")) : null,
      align: text("hero.align"),
    },
    spacingScale: on("spacingScale.on") ? Number(text("spacingScale")) : null,
    customCss: text("customCss"),
  };
}

/**
 * Stand des Entwurfs, den die Seite gezeigt hat („keiner“ = es gab keinen). Fehlt das Feld, gilt
 * „keiner“ – lieber einmal zu oft warnen als fremde Änderungen überschreiben.
 */
function draftStamp(form: FormData): Date | null {
  const raw = String(form.get("draftStamp") ?? "");
  const date = new Date(raw);
  return raw && !Number.isNaN(date.getTime()) ? date : null;
}

/** Feldnamen des Schemas („usps.1“, „textBlock.title“) → Namen im Formular */
function formField(path: string): string {
  const usp = /^usps\.(\d)$/.exec(path);
  if (usp) return `usp${Number(usp[1]) + 1}`;
  if (path === "textBlock.title") return "textTitle";
  if (path === "textBlock.text") return "textBody";
  if (path.startsWith("advanced.")) return `adv.${path.slice("advanced.".length)}`;
  return path.split(".")[0] ?? path;
}

export async function saveDraftAction(_prev: FormState, form: FormData): Promise<FormState> {
  const { session, tenant } = await requirePermission("shop:design");
  const values: Record<string, string> = {};
  for (const [key, value] of form.entries()) if (typeof value === "string") values[key] = value;

  const design = await withTenant(db, tenant.tenantId, (tx) => getDesign(tx));
  if (!design) return { error: "Kein Shop gefunden." };
  let base = design.draft ?? design.live;
  const input = formInput(form);
  if (input.advanced && !(await limitsOf(tenant.tenantId)).limits.design) {
    return { error: "Die erweiterte Gestaltung gibt es ab dem Tarif Shop.", values };
  }

  // Eigene Schrift (WOFF2) – vor dem Anwenden, damit sie gleich gewählt werden kann
  let newFont: { name: string; path: string } | null = null;
  const fontFile = form.get("customFont");
  if (input.advanced && fontFile instanceof File && fontFile.size > 0) {
    if (form.get("fontLicense") !== "on") {
      return {
        fieldErrors: { fontLicense: "Bitte bestätigen, dass du die Schrift im Web nutzen darfst." },
        values,
      };
    }
    try {
      newFont = await storeFont(tenant.tenantId, {
        name: fontFile.name,
        data: new Uint8Array(await fontFile.arrayBuffer()),
      });
    } catch (error) {
      if (error instanceof FontError) return { fieldErrors: { customFont: error.message }, values };
      throw error;
    }
    base = { ...base, advanced: { ...base.advanced, customFont: newFont } };
  }

  const applied = applyThemeInput(base, input);
  if (!applied.ok) {
    if (newFont) await removeFont(newFont.path);
    const fieldErrors: Record<string, string> = {};
    for (const [path, message] of Object.entries(applied.fieldErrors)) {
      fieldErrors[formField(path)] ??= message;
    }
    return { fieldErrors, error: "Bitte die markierten Felder prüfen.", values };
  }

  let heroImage: ShopTheme["heroImage"] = base.heroImage;
  const upload = form.get("heroImage");
  if (upload instanceof File && upload.size > 0) {
    try {
      heroImage = await storeImage(
        STORAGE_ROOT,
        themeImageDir(tenant.tenantId),
        Buffer.from(await upload.arrayBuffer()),
      );
    } catch (error) {
      if (error instanceof ImageError) return { fieldErrors: { heroImage: error.message }, values };
      throw error;
    }
  } else if (form.get("removeHeroImage") === "on") {
    heroImage = null;
  }

  try {
    await withTenant(db, tenant.tenantId, (tx) =>
      saveDraft(
        tx,
        design.shopId,
        { ...applied.theme, heroImage },
        { by: session.user.name, expected: draftStamp(form) },
      ),
    );
  } catch (error) {
    if (!(error instanceof DesignError)) throw error;
    if (heroImage && heroImage !== base.heroImage) await removeImage(STORAGE_ROOT, heroImage);
    if (newFont) await removeFont(newFont.path);
    // Ohne revalidatePath: Das Formular behält den alten Stand und meldet beim nächsten Klick
    // wieder den Konflikt, bis die Person die Seite neu geladen hat
    if (error instanceof DraftConflictError) {
      return {
        error: `${error.message} Deine Eingaben stehen noch im Formular – erst nach dem Neuladen der Seite speichern.`,
        values,
      };
    }
    const fieldErrors: Record<string, string> = {};
    for (const problem of error.problems) fieldErrors[formField(problem.field)] ??= problem.message;
    return { fieldErrors, error: error.message, values };
  }
  // Ein im Entwurf ersetztes Bild darf erst weg, wenn kein Design es mehr nutzt
  await dropIfUnused(tenant.tenantId, design.shopId, base.heroImage);
  revalidatePath(PATH);
  return { notice: "Als Entwurf gespeichert – der Shop zeigt weiter das veröffentlichte Design." };
}

export async function publishDraftAction(form: FormData): Promise<void> {
  const { session, tenant } = await requirePermission("shop:design");
  const design = await withTenant(db, tenant.tenantId, (tx) => getDesign(tx));
  if (!design?.draft) redirect(`${PATH}?hinweis=kein-entwurf`);
  let unused: NonNullable<ShopTheme["heroImage"]>[] = [];
  try {
    const result = await withTenant(db, tenant.tenantId, (tx) =>
      publishDraft(tx, {
        tenantId: tenant.tenantId,
        shopId: design.shopId,
        userId: session.user.id,
        expected: draftStamp(form),
      }),
    );
    unused = result.unusedImages;
  } catch (error) {
    if (error instanceof DraftConflictError) redirect(`${PATH}?hinweis=geaendert`);
    if (error instanceof DesignError) redirect(`${PATH}?hinweis=pruefen`);
    throw error;
  }
  await Promise.all(unused.map((image) => removeImage(STORAGE_ROOT, image)));
  revalidatePath(PATH);
  redirect(`${PATH}?hinweis=veroeffentlicht`);
}

export async function discardDraftAction(): Promise<void> {
  const { tenant } = await requirePermission("shop:design");
  const design = await withTenant(db, tenant.tenantId, (tx) => getDesign(tx));
  if (design?.draft) {
    await withTenant(db, tenant.tenantId, (tx) => discardDraft(tx, design.shopId));
    await dropIfUnused(tenant.tenantId, design.shopId, design.draft.heroImage);
  }
  revalidatePath(PATH);
  redirect(`${PATH}?hinweis=verworfen`);
}

export async function restoreVersionAction(form: FormData): Promise<void> {
  const { session, tenant } = await requirePermission("shop:design");
  const id = z.uuid().safeParse(form.get("versionId"));
  const design = await withTenant(db, tenant.tenantId, (tx) => getDesign(tx));
  if (!id.success || !design) redirect(`${PATH}?hinweis=fehler`);
  try {
    // RLS und die Shop-ID begrenzen auf die eigenen Versionen
    await withTenant(db, tenant.tenantId, (tx) =>
      restoreVersion(tx, design.shopId, id.data, session.user.name),
    );
  } catch (error) {
    if (error instanceof DesignError) redirect(`${PATH}?hinweis=fehler`);
    throw error;
  }
  revalidatePath(PATH);
  redirect(`${PATH}?hinweis=geladen`);
}

/** Neuer Vorschau-Link (24 h) und gleich dorthin; „Vorschau beenden“ führt zurück */
export async function openPreviewAction(): Promise<void> {
  const { tenant } = await requirePermission("shop:design");
  const design = await withTenant(db, tenant.tenantId, (tx) => getDesign(tx));
  if (!design?.draft) redirect(`${PATH}?hinweis=kein-entwurf`);
  const { token } = await withTenant(db, tenant.tenantId, (tx) =>
    createPreviewToken(tx, design.shopId),
  );
  redirect(previewUrl(design.slug, token));
}

const MAX_TOKEN_FILE = 512 * 1024;

/** Token-Datei (W3C Design Tokens, z. B. aus Figma/Tokens Studio) als Entwurf übernehmen (G5) */
export async function importTokensAction(_prev: FormState, form: FormData): Promise<FormState> {
  const { session, tenant } = await requirePermission("shop:design");
  if (!(await limitsOf(tenant.tenantId)).limits.design) {
    return { error: "Die Übernahme eines Entwurfs gibt es ab dem Tarif Shop." };
  }
  const file = form.get("tokens");
  if (!(file instanceof File) || file.size === 0) return { error: "Bitte eine Datei wählen." };
  if (file.size > MAX_TOKEN_FILE) return { error: "Die Datei ist größer als 512 KB." };
  let tokens: unknown;
  try {
    tokens = JSON.parse(await file.text());
  } catch {
    return { error: "Die Datei ist kein gültiges JSON." };
  }
  try {
    const result = await importDesign({
      tenantId: tenant.tenantId,
      source: `Token-Datei ${file.name}`.slice(0, 120),
      tokens,
      by: { claude: false, name: session.user.name },
    });
    revalidatePath(PATH);
    const r = result.report;
    return {
      notice: `Als Entwurf übernommen: ${r.applied.length} übernommen, ${r.adjusted.length} angepasst, ${r.unsupported.length} nicht möglich – Details im Verlauf oben. Prüfe die Vorschau, bevor du veröffentlichst.`,
    };
  } catch (error) {
    if (error instanceof ImportError) return { error: error.message };
    throw error;
  }
}
