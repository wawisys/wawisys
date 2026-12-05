"use server";

import { revalidatePath } from "next/cache";
import {
  ConsentConfigSchema,
  mergePrivacySection,
  parseConsentConfig,
  privacySection,
} from "@wawisys/consent";
import {
  getConsentSettings,
  getLegalPages,
  saveConsentSettings,
  saveLegalPage,
  withTenant,
} from "@wawisys/db";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/session";

export interface ConsentFormState {
  error?: string;
  notice?: string;
  fieldErrors?: Record<string, string>;
}

const PATH = "/einstellungen/cookie-banner";

/**
 * Einstellungen des Cookie-Banners speichern (Recht settings:write). Geprüft mit dem Schema aus
 * @wawisys/consent. Ändern sich Kategorien oder Dienste, steigt die Version – dann fragt der
 * Banner alle Besucher neu, denn ihre Einwilligung galt für die alte Auswahl.
 */
export async function saveConsentAction(
  _prev: ConsentFormState,
  form: FormData,
): Promise<ConsentFormState> {
  const { session, tenant } = await requirePermission("settings:write");
  let raw: unknown;
  try {
    raw = JSON.parse(String(form.get("config") ?? ""));
  } catch {
    return { error: "Die Eingaben ließen sich nicht lesen. Bitte die Seite neu laden." };
  }
  const parsed = ConsentConfigSchema.safeParse(raw);
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of parsed.error.issues) {
      fieldErrors[issue.path.join(".") || "config"] ??= issue.message;
    }
    return { error: "Bitte die markierten Angaben prüfen.", fieldErrors };
  }
  const next = parsed.data;
  const changed = await withTenant(db, tenant.tenantId, async (tx) => {
    const current = parseConsentConfig((await getConsentSettings(tx)) ?? {});
    const ask =
      JSON.stringify(current.categories) !== JSON.stringify(next.categories) ||
      JSON.stringify(current.integrations) !== JSON.stringify(next.integrations);
    const version = current.general.version + (ask ? 1 : 0);
    await saveConsentSettings(
      tx,
      tenant.tenantId,
      { ...next, general: { ...next.general, version } },
      session.user.id,
    );
    return ask;
  });
  revalidatePath(PATH);
  return {
    notice: changed
      ? "Gespeichert. Weil sich Kategorien oder Dienste geändert haben, fragt der Banner alle Besucher neu."
      : "Gespeichert.",
  };
}

/** Alle Besucher erneut fragen (z. B. nach einer Änderung der Datenschutzerklärung) */
export async function askAgainAction(): Promise<void> {
  const { session, tenant } = await requirePermission("settings:write");
  await withTenant(db, tenant.tenantId, async (tx) => {
    const current = parseConsentConfig((await getConsentSettings(tx)) ?? {});
    await saveConsentSettings(
      tx,
      tenant.tenantId,
      { ...current, general: { ...current.general, version: current.general.version + 1 } },
      session.user.id,
    );
  });
  revalidatePath(PATH);
}

/**
 * Baustein „Cookies und Dienste“ (K2) in die Datenschutzerklärung übernehmen – aus den
 * gespeicherten Einstellungen. Ein vorhandener Abschnitt wird ersetzt, der übrige Text bleibt.
 */
export async function insertPrivacyAction(): Promise<ConsentFormState> {
  const { tenant } = await requirePermission("settings:write");
  await withTenant(db, tenant.tenantId, async (tx) => {
    const config = parseConsentConfig((await getConsentSettings(tx)) ?? {});
    const current = (await getLegalPages(tx)).privacy;
    await saveLegalPage(
      tx,
      tenant.tenantId,
      "privacy",
      mergePrivacySection(current, privacySection(config)),
    );
  });
  revalidatePath(PATH);
  revalidatePath("/einstellungen/rechtstexte");
  revalidatePath("/einstellungen/livegang");
  return {
    notice:
      "In die Datenschutzerklärung übernommen. Bitte lies den Abschnitt unter Rechtstexte gegen – den Text verantwortest du selbst.",
  };
}
