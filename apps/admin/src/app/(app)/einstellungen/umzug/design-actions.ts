"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getImportSource, withTenant, type ImportReport } from "@wawisys/db";
import { db } from "@/lib/db";
import { importDesign, ImportError } from "@/lib/design-import-run";
import { openSource, SourceError } from "@/lib/importers";
import { limitsOf } from "@/lib/plan";
import { requirePermission } from "@/lib/session";
import { importSiteDesign, normalizeSiteUrl } from "@/lib/site-design-fetch";
import { fromShopwareConfig, ThemeExportError } from "@/lib/theme-export";

/* Umzug, Schritt Design (Phase U, U1): bisheriges Design von der Website als Entwurf übernehmen. */

export interface SiteDesignState {
  error?: string;
  report?: ImportReport;
  url?: string;
}

const schema = z.object({
  url: z.string().trim().min(1, "Bitte gib die Adresse deines bisherigen Shops an.").max(300),
  owner: z.literal("on", "Bitte bestätige, dass die Website dir gehört."),
});

export async function importSiteDesignAction(
  _prev: SiteDesignState,
  form: FormData,
): Promise<SiteDesignState> {
  const { session, tenant } = await requirePermission("shop:design");
  if (!(await limitsOf(tenant.tenantId)).limits.design) {
    return { error: "Das bisherige Design übernehmen gibt es ab dem Tarif Shop." };
  }
  const parsed = schema.safeParse({ url: form.get("url"), owner: form.get("owner") ?? "" });
  if (!parsed.success) return { error: parsed.error.issues[0]!.message };
  const url = normalizeSiteUrl(parsed.data.url);
  if (!url) return { error: "Bitte eine gültige Adresse angeben, z. B. https://mein-shop.de" };
  try {
    const result = await importSiteDesign({
      tenantId: tenant.tenantId,
      url,
      by: { claude: false, name: session.user.name },
    });
    revalidatePath("/einstellungen/shop");
    revalidatePath("/einstellungen/umzug/assistent");
    return result;
  } catch (error) {
    if (error instanceof ImportError) return { error: error.message };
    console.error("[umzug] Design übernehmen:", error instanceof Error ? error.message : error);
    return {
      error: `${url.host} ließ sich nicht auslesen. Ist die Seite öffentlich erreichbar? Sonst hilft ein Theme-Export oder die wawisys-Vorlage.`,
    };
  }
}

/** Shopware 6 (U2): Theme-Konfiguration über die Verbindung des Umzugs übernehmen */
export async function importShopwareDesignAction(): Promise<SiteDesignState> {
  const { session, tenant } = await requirePermission("shop:design");
  if (!(await limitsOf(tenant.tenantId)).limits.design) {
    return { error: "Das bisherige Design übernehmen gibt es ab dem Tarif Shop." };
  }
  const source = await withTenant(db, tenant.tenantId, (tx) => getImportSource(tx, "shopware"));
  if (!source) return { error: "Bitte zuerst Shopware unter Umzug verbinden." };
  try {
    const shop = await openSource(source);
    const config = await shop.designConfig?.();
    if (!config) return { error: "In Shopware ist kein aktives Theme zugeordnet." };
    const design = fromShopwareConfig(config.fields);
    const { report } = await importDesign({
      tenantId: tenant.tenantId,
      source: `Shopware-Theme „${config.name}“`.slice(0, 120),
      tokens: design.tokens,
      theme: design.theme,
      notes: design.notes,
      by: { claude: false, name: session.user.name },
    });
    revalidatePath("/einstellungen/shop");
    revalidatePath("/einstellungen/umzug/assistent");
    return { report };
  } catch (error) {
    if (
      error instanceof SourceError ||
      error instanceof ThemeExportError ||
      error instanceof ImportError
    )
      return { error: error.message };
    throw error;
  }
}
