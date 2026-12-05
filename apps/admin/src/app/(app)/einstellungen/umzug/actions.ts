"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import {
  createJob,
  deleteImportSource,
  getImportSource,
  listJobs,
  saveImportSource,
  updateImportSource,
  withTenant,
} from "@wawisys/db";
import {
  normalizePlentyUrl,
  normalizeShopDomain,
  normalizeWeclappUrl,
  normalizeWooUrl,
} from "@wawisys/import";
import { db } from "@/lib/db";
import {
  isProvider,
  SourceError,
  testSource,
  type Provider,
  type SourceCredentials,
} from "@/lib/importers";
import { SHOP_IMPORT_JOB } from "@/lib/jobs/shop-import";
import { seal } from "@/lib/secret-box";
import { requirePermission } from "@/lib/session";

export interface UmzugState {
  error?: string;
  message?: string;
  values?: Record<string, string>;
}

/** Seite der Quelle und den Umzugs-Assistenten neu laden */
function refresh(provider: Provider) {
  revalidatePath(`/einstellungen/umzug/${provider}`);
  revalidatePath("/einstellungen/umzug/assistent");
}

function credentialsFrom(
  provider: Provider,
  form: FormData,
): { address: string; credentials: SourceCredentials } | string {
  const text = (name: string) => String(form.get(name) ?? "").trim();
  if (provider === "billbee") {
    const username = text("username");
    const apiPassword = String(form.get("password") ?? "");
    if (!username || !apiPassword) {
      return "Bitte Billbee-Benutzername (E-Mail) und API-Passwort angeben.";
    }
    // Billbee hat eine feste API-Adresse; als „Adresse“ steht das Konto
    return { address: username.toLowerCase(), credentials: { username, apiPassword } };
  }
  if (provider === "plenty") {
    const address = normalizePlentyUrl(text("shop"));
    if (!address) return "Bitte die Adresse deines plentyONE-Systems angeben (https://…).";
    const username = text("username");
    const password = String(form.get("password") ?? "");
    if (username.length < 5 || !password) {
      return "Bitte Benutzername (mind. 5 Zeichen) und Passwort des REST-Benutzers angeben.";
    }
    return { address, credentials: { username, password } };
  }
  if (provider === "weclapp") {
    const address = normalizeWeclappUrl(text("shop"));
    if (!address) return "Bitte die weclapp-Adresse angeben, z. B. firma.weclapp.com.";
    const token = text("token");
    if (!/^[A-Za-z0-9-]{20,100}$/.test(token)) return "Bitte das API-Token aus weclapp einfügen.";
    return { address, credentials: { token } };
  }
  if (provider === "shopware") {
    const address = normalizeWooUrl(text("shop"));
    if (!address) return "Bitte die Adresse des Shops angeben (https://…).";
    const clientId = text("clientId");
    const clientSecret = text("clientSecret");
    if (!/^SWIA[A-Z0-9]{10,}$/i.test(clientId) || clientSecret.length < 20) {
      return "Zugangs-ID (beginnt mit SWIA…) und Sicherheitsschlüssel der Integration einfügen.";
    }
    return { address, credentials: { clientId, clientSecret } };
  }
  if (provider === "woocommerce") {
    const address = normalizeWooUrl(text("shop"));
    if (!address) return "Bitte die Adresse des Shops angeben (https://…).";
    const consumerKey = text("consumerKey");
    const consumerSecret = text("consumerSecret");
    if (!/^ck_[a-f0-9]{20,}$/.test(consumerKey) || !/^cs_[a-f0-9]{20,}$/.test(consumerSecret)) {
      return "Consumer Key (ck_…) und Consumer Secret (cs_…) aus WooCommerce einfügen.";
    }
    return { address, credentials: { consumerKey, consumerSecret } };
  }
  const address = normalizeShopDomain(text("shop"));
  if (!address) return "Bitte die Shopify-Adresse angeben, z. B. dein-shop.myshopify.com.";
  if (text("kind") === "token") {
    const accessToken = text("accessToken");
    if (!/^shpat_[A-Za-z0-9]{20,}$/.test(accessToken))
      return "Das Admin-API-Token beginnt mit shpat_.";
    return { address, credentials: { kind: "token", accessToken } };
  }
  const clientId = text("clientId");
  const clientSecret = text("clientSecret");
  if (!/^[A-Za-z0-9_-]{16,}$/.test(clientId) || clientSecret.length < 16) {
    return "Bitte Client-ID und Client-Secret aus dem Dev Dashboard einfügen.";
  }
  return { address, credentials: { kind: "client", clientId, clientSecret } };
}

/** Verbinden: Zugang prüfen (Shop lesen), dann verschlüsselt speichern */
export async function connectSourceAction(_prev: UmzugState, form: FormData): Promise<UmzugState> {
  const { tenant } = await requirePermission("import:run");
  const provider = String(form.get("provider") ?? "");
  if (!isProvider(provider)) return { error: "Unbekannte Quelle." };
  const values = {
    shop: String(form.get("shop") ?? ""),
    kind: String(form.get("kind") ?? "client"),
    clientId: String(form.get("clientId") ?? ""),
    consumerKey: String(form.get("consumerKey") ?? ""),
    username: String(form.get("username") ?? ""),
  };
  const parsed = credentialsFrom(provider, form);
  if (typeof parsed === "string") return { error: parsed, values };
  let session;
  try {
    session = await testSource(provider, parsed.address, parsed.credentials);
  } catch (error) {
    if (error instanceof SourceError) return { error: error.message, values };
    return { error: "Die Quelle ist gerade nicht erreichbar. Später erneut versuchen.", values };
  }
  await withTenant(db, tenant.tenantId, async (tx) => {
    const saved = await saveImportSource(tx, tenant.tenantId, {
      provider,
      shopDomain: parsed.address,
      secretEncrypted: seal(
        JSON.stringify(parsed.credentials),
        "import_sources.secret_encrypted",
        tenant.tenantId,
      ),
      shopName: session.name,
    });
    // Steuersätze, die die Quelle kennt (WooCommerce-Steuerklassen), als Vorschlag übernehmen
    if (Object.keys(session.suggestedTaxByType).length) {
      await updateImportSource(tx, saved.id, {
        settings: {
          ...saved.settings,
          defaultTaxRate: session.suggestedTaxByType.standard ?? saved.settings.defaultTaxRate,
          taxByType: { ...session.suggestedTaxByType, ...saved.settings.taxByType },
        },
      });
    }
  });
  refresh(provider);
  return { message: `Verbunden mit „${session.name}“.` };
}

const settingsSchema = z.object({
  provider: z.string().refine(isProvider),
  defaultTaxRate: z.coerce
    .number()
    .refine((n) => [0, 7, 19].includes(n), "Steuersatz 0, 7 oder 19."),
  taxByType: z.string().max(5000),
  importCustomers: z.string().optional(),
});

/** „Bücher = 7“ je Zeile → { Bücher: 7 } */
function parseTaxByType(text: string): Record<string, number> | string {
  const result: Record<string, number> = {};
  for (const [i, raw] of text.split("\n").entries()) {
    const line = raw.trim();
    if (!line) continue;
    const match = /^(.+?)\s*=\s*(0|7|19)\s*%?$/.exec(line);
    if (!match) return `Zeile ${i + 1}: so schreiben „Name = 7“.`;
    result[match[1]!] = Number(match[2]);
  }
  return result;
}

export async function saveImportSettingsAction(
  _prev: UmzugState,
  form: FormData,
): Promise<UmzugState> {
  const { tenant } = await requirePermission("import:run");
  const parsed = settingsSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0]!.message };
  const taxByType = parseTaxByType(parsed.data.taxByType);
  if (typeof taxByType === "string") return { error: taxByType };
  await withTenant(db, tenant.tenantId, async (tx) => {
    const source = await getImportSource(tx, parsed.data.provider);
    if (!source) return;
    await updateImportSource(tx, source.id, {
      settings: {
        defaultTaxRate: parsed.data.defaultTaxRate,
        taxByType,
        importCustomers: parsed.data.importCustomers === "on",
      },
    });
  });
  refresh(parsed.data.provider as Provider);
  return { message: "Gespeichert." };
}

/** Probelauf oder Import als Hintergrund-Job (einer zur Zeit, über alle Quellen) */
export async function startImportJobAction(form: FormData): Promise<void> {
  const { tenant, session } = await requirePermission("import:run");
  const provider = String(form.get("provider") ?? "");
  if (!isProvider(provider)) return;
  const mode = form.get("mode") === "import" ? "import" : "dryrun";
  await withTenant(db, tenant.tenantId, async (tx) => {
    const [latest] = await listJobs(tx, SHOP_IMPORT_JOB, 1);
    if (latest && (latest.status === "queued" || latest.status === "running")) return;
    await createJob(tx, tenant.tenantId, {
      type: SHOP_IMPORT_JOB,
      payload: { provider, mode },
      status: "queued",
      userId: session.user.id,
    });
  });
  refresh(provider);
}

export async function disconnectSourceAction(form: FormData): Promise<void> {
  const { tenant } = await requirePermission("import:run");
  const provider = String(form.get("provider") ?? "");
  if (!isProvider(provider)) return;
  await withTenant(db, tenant.tenantId, (tx) => deleteImportSource(tx, provider));
  refresh(provider);
}
