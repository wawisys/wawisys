"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import {
  connectShippingAccount,
  createShippingZone,
  deleteShippingZone,
  disconnectShippingAccount,
  getShippingAccount,
  setZoneShippingOption,
  updateDhlSettings,
  updateShippingSettings,
  isShippingCountry,
  listShippingZones,
  parsePrice,
  setDeliveryNoteSettings,
  updateShippingZone,
  withTenant,
} from "@wawisys/db";
import type { FormState } from "../../../(auth)/actions";
import { db } from "@/lib/db";
import { open, seal } from "@/lib/secret-box";
import { SendcloudClient, SendcloudError } from "@/lib/sendcloud";
import { requirePermission } from "@/lib/session";
import {
  checkBillingNumber,
  DHL_PRODUCT_CODES,
  DHL_PRODUCTS,
  DhlError,
  dhlProductOf,
} from "@/lib/dhl";
import { dhlBillingNumber, dhlFor, dhlOptionsFor, sendcloudFor, zoneOptions } from "@/lib/shipping";

const zoneSchema = z.object({
  id: z.uuid().optional(),
  name: z.string().trim().min(2, "Bitte einen Namen angeben.").max(60),
  countries: z.array(z.string().refine(isShippingCountry)).min(1, "Mindestens ein Land wählen."),
  price: z.string().transform((v, ctx) => {
    const cents = parsePrice(v);
    if (cents === null) ctx.addIssue({ code: "custom", message: "Preis wie 4,90 eingeben." });
    return cents ?? 0;
  }),
  deliveryTime: z
    .string()
    .trim()
    .min(3, "Bitte eine Lieferzeit angeben, z. B. 2–4 Werktage.")
    .max(60),
  subscriptionPrice: z.string().transform((v, ctx) => {
    if (v.trim() === "") return null;
    const cents = parsePrice(v);
    if (cents === null)
      ctx.addIssue({ code: "custom", message: "Betrag wie 2,90 eingeben oder leer lassen." });
    return cents;
  }),
  freeFrom: z.string().transform((v, ctx) => {
    if (v.trim() === "") return null;
    const cents = parsePrice(v);
    if (cents === null)
      ctx.addIssue({ code: "custom", message: "Betrag wie 50 eingeben oder leer lassen." });
    return cents;
  }),
});

export async function saveZoneAction(_prev: FormState, form: FormData): Promise<FormState> {
  const { tenant } = await requirePermission("settings:write");
  const parsed = zoneSchema.safeParse({
    id: form.get("id") || undefined,
    name: form.get("name"),
    countries: form.getAll("countries"),
    price: form.get("price"),
    freeFrom: form.get("freeFrom") ?? "",
    deliveryTime: form.get("deliveryTime") ?? "",
    subscriptionPrice: form.get("subscriptionPrice") ?? "",
  });
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of parsed.error.issues) fieldErrors[String(issue.path[0])] ??= issue.message;
    return { fieldErrors, error: "Bitte die markierten Felder prüfen." };
  }
  const { id, ...zone } = parsed.data;
  const conflict = await withTenant(db, tenant.tenantId, async (tx) => {
    // Jedes Land nur in einer Zone, sonst wären die Versandkosten nicht eindeutig
    const others = (await listShippingZones(tx)).filter((z) => z.id !== id);
    const taken = zone.countries.filter((c) => others.some((o) => o.countries.includes(c)));
    if (taken.length > 0) return taken;
    if (id) await updateShippingZone(tx, id, zone);
    else await createShippingZone(tx, tenant.tenantId, zone);
    return null;
  });
  if (conflict)
    return { fieldErrors: { countries: `Schon in einer anderen Zone: ${conflict.join(", ")}` } };
  revalidatePath("/einstellungen/versand");
  return { notice: id ? "Zone gespeichert." : "Zone angelegt." };
}

export async function deleteZoneAction(form: FormData): Promise<void> {
  const { tenant } = await requirePermission("settings:write");
  const id = z.uuid().safeParse(form.get("id"));
  if (!id.success) return;
  await withTenant(db, tenant.tenantId, (tx) => deleteShippingZone(tx, id.data));
  revalidatePath("/einstellungen/versand");
}

// ---------------------------------------------------------------- Versandetiketten (P1)

const keysSchema = z.object({
  publicKey: z
    .string()
    .trim()
    .min(8, "Bitte den Public Key aus Sendcloud eintragen.")
    .max(200, "Public Key: zu lang."),
  secretKey: z
    .string()
    .trim()
    .min(8, "Bitte den Secret Key aus Sendcloud eintragen.")
    .max(200, "Secret Key: zu lang."),
});

/** Schlüssel prüfen (Absenderadressen abrufen) und verschlüsselt speichern */
export async function connectSendcloudAction(_prev: FormState, form: FormData): Promise<FormState> {
  const { tenant } = await requirePermission("settings:write");
  const parsed = keysSchema.safeParse({
    publicKey: form.get("publicKey") ?? "",
    secretKey: form.get("secretKey") ?? "",
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message };
  const { publicKey, secretKey } = parsed.data;
  let senders;
  try {
    senders = await new SendcloudClient(publicKey, secretKey).senderAddresses();
  } catch (error) {
    if (error instanceof SendcloudError) return { error: error.message };
    throw error;
  }
  await withTenant(db, tenant.tenantId, async (tx) => {
    await connectShippingAccount(tx, tenant.tenantId, {
      provider: "sendcloud",
      publicKey,
      secretEncrypted: seal(secretKey, "shipping_accounts.secret_encrypted", tenant.tenantId),
      keyHint: secretKey.slice(-4),
    });
    // Nur eine Absenderadresse: gleich übernehmen
    const account = await getShippingAccount(tx);
    if (senders.length === 1 && !account?.senderAddressId)
      await updateShippingSettings(tx, "sendcloud", {
        senderAddressId: senders[0]!.id,
        senderLabel: senders[0]!.label,
        labelFormat: account!.labelFormat,
        packagingWeight: account!.packagingWeight,
        defaultWeight: account!.defaultWeight,
      });
  });
  revalidatePath("/einstellungen/versand");
  return {
    notice:
      senders.length === 0
        ? "Verbunden. Lege in Sendcloud noch eine Absenderadresse an."
        : "Mit Sendcloud verbunden.",
  };
}

const grams = (label: string, min: number, max: number) =>
  z.coerce
    .number({ error: `${label}: bitte eine Zahl in Gramm.` })
    .int(`${label}: ganze Gramm.`)
    .min(min, `${label}: mindestens ${min} g.`)
    .max(max, `${label}: höchstens ${max.toLocaleString("de-DE")} g.`);

const settingsSchema = z.object({
  senderAddressId: z.string().trim().max(40),
  labelFormat: z.enum(["a4", "a6"], "Bitte A4 oder A6 wählen."),
  packagingWeight: grams("Verpackung", 0, 100_000),
  defaultWeight: grams("Standardgewicht", 1, 1_000_000),
});

export async function saveSendcloudSettingsAction(
  _prev: FormState,
  form: FormData,
): Promise<FormState> {
  const { tenant } = await requirePermission("settings:write");
  const parsed = settingsSchema.safeParse({
    senderAddressId: form.get("senderAddressId") ?? "",
    labelFormat: form.get("labelFormat"),
    packagingWeight: form.get("packagingWeight") ?? "0",
    defaultWeight: form.get("defaultWeight") ?? "",
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message };
  const { senderAddressId, ...rest } = parsed.data;
  return withTenant(db, tenant.tenantId, async (tx) => {
    const account = await getShippingAccount(tx);
    if (!account) return { error: "Erst mit Sendcloud verbinden." };
    let senderLabel: string | null = null;
    if (senderAddressId) {
      try {
        const sender = (await sendcloudFor(account).senderAddresses()).find(
          (s) => s.id === senderAddressId,
        );
        if (!sender) return { error: "Diese Absenderadresse gibt es in Sendcloud nicht mehr." };
        senderLabel = sender.label;
      } catch (error) {
        if (error instanceof SendcloudError) return { error: error.message };
        throw error;
      }
    }
    await updateShippingSettings(tx, "sendcloud", {
      ...rest,
      senderAddressId: senderAddressId || null,
      senderLabel,
    });
    revalidatePath("/einstellungen/versand");
    return { notice: "Gespeichert." };
  });
}

export async function disconnectSendcloudAction(): Promise<void> {
  const { tenant } = await requirePermission("settings:write");
  await withTenant(db, tenant.tenantId, (tx) => disconnectShippingAccount(tx, "sendcloud"));
  revalidatePath("/einstellungen/versand");
}

/** Standard-Versandart einer Zone – nur eine, die Sendcloud für diese Strecke anbietet */
export async function setZoneShippingOptionAction(
  _prev: FormState,
  form: FormData,
): Promise<FormState> {
  const { tenant } = await requirePermission("settings:write");
  const zoneId = z.uuid().safeParse(form.get("zoneId"));
  const code = String(form.get("code") ?? "").trim();
  if (!zoneId.success || code.length > 120) return { error: "Ungültige Eingabe." };
  return withTenant(db, tenant.tenantId, async (tx) => {
    const zone = (await listShippingZones(tx)).find((z) => z.id === zoneId.data);
    if (!zone) return { error: "Zone nicht gefunden." };
    if (!code) {
      await setZoneShippingOption(tx, zone.id, null);
      revalidatePath("/einstellungen/versand");
      return { notice: "Gespeichert." };
    }
    // DHL direkt: nur Produkte mit Abrechnungsnummer, passend zum Land der Zone
    if (dhlProductOf(code)) {
      const dhl = await getShippingAccount(tx, "dhl");
      const option = dhl
        ? dhlOptionsFor(dhl, zone.countries[0] ?? "DE").find((o) => o.code === code)
        : undefined;
      if (!option) return { error: "Dieses DHL-Produkt passt nicht zu dieser Zone." };
      if (zone.countries.some((c) => (c === "DE") !== DHL_PRODUCTS[option.product].domestic))
        return {
          error: "Die Zone mischt Deutschland und Ausland – dafür gibt es kein DHL-Produkt.",
        };
      await setZoneShippingOption(tx, zone.id, { code, name: option.name });
      revalidatePath("/einstellungen/versand");
      return { notice: "Gespeichert." };
    }
    const account = await getShippingAccount(tx);
    if (!account) return { error: "Sendcloud ist nicht verbunden." };
    try {
      const option = (await zoneOptions(account, zone.countries[0]!)).find((o) => o.code === code);
      if (!option) return { error: "Diese Versandart bietet Sendcloud hier nicht an." };
      await setZoneShippingOption(tx, zone.id, {
        code,
        name: `${option.carrier} – ${option.name}`.slice(0, 120),
      });
    } catch (error) {
      if (error instanceof SendcloudError) return { error: error.message };
      throw error;
    }
    revalidatePath("/einstellungen/versand");
    return { notice: "Gespeichert." };
  });
}

// ---------------------------------------------------------------- DHL direkt (P1b)

const dhlSchema = z.object({
  username: z.string().trim().max(80),
  password: z.string().max(200),
  sandbox: z.boolean(),
  billing: z.record(z.enum(DHL_PRODUCT_CODES), z.string().trim().max(20)),
  sender: z.object({
    name: z.string().trim().min(2, "Absender: Name fehlt.").max(50),
    street: z.string().trim().min(2, "Absender: Straße fehlt.").max(50),
    houseNumber: z.string().trim().max(10),
    postalCode: z.string().trim().min(4, "Absender: PLZ fehlt.").max(10),
    city: z.string().trim().min(2, "Absender: Ort fehlt.").max(40),
    country: z.literal("DE", "Absender muss in Deutschland sein."),
    email: z.union([z.literal(""), z.email("Absender: ungültige E-Mail.")]),
    phone: z.string().trim().max(20),
  }),
  labelFormat: z.enum(["a4", "a6"], "Bitte A4 oder 100 × 200 mm wählen."),
  packagingWeight: grams("Verpackung", 0, 100_000),
  defaultWeight: grams("Standardgewicht", 1, 1_000_000),
});

/** Beispiel-Empfänger für die Prüfung: im Inland der Absender selbst, sonst eine Adresse in Wien */
const SAMPLE_ABROAD = {
  name: "Prüfung wawisys",
  street: "Stephansplatz",
  houseNumber: "1",
  postalCode: "1010",
  city: "Wien",
  country: "AT",
};

/** DHL verbinden bzw. ändern: Zugang im Prüfmodus von DHL testen, dann speichern */
export async function saveDhlAction(_prev: FormState, form: FormData): Promise<FormState> {
  const { tenant } = await requirePermission("settings:write");
  const parsed = dhlSchema.safeParse({
    username: form.get("username") ?? "",
    password: String(form.get("password") ?? ""),
    sandbox: form.get("sandbox") === "on",
    billing: Object.fromEntries(DHL_PRODUCT_CODES.map((p) => [p, form.get(`billing_${p}`) ?? ""])),
    sender: {
      name: form.get("senderName") ?? "",
      street: form.get("senderStreet") ?? "",
      houseNumber: form.get("senderHouse") ?? "",
      postalCode: form.get("senderPostalCode") ?? "",
      city: form.get("senderCity") ?? "",
      country: "DE",
      email: String(form.get("senderEmail") ?? "").trim(),
      phone: form.get("senderPhone") ?? "",
    },
    labelFormat: form.get("labelFormat"),
    packagingWeight: form.get("packagingWeight") ?? "0",
    defaultWeight: form.get("defaultWeight") ?? "",
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message };
  const data = parsed.data;
  // Im Testmodus nutzt wawisys DHLs Sandbox-Zugang – Benutzer und Passwort sind dann freiwillig
  if (!data.sandbox && data.username.length < 2)
    return { error: "Bitte den Systembenutzer eintragen." };
  const billingNumbers: Record<string, string> = {};
  for (const product of DHL_PRODUCT_CODES) {
    const value = (data.billing[product] ?? "").replace(/\s/g, "");
    const problem = checkBillingNumber(product, value);
    if (problem) return { error: problem };
    if (value) billingNumbers[product] = value;
  }
  if (!data.sandbox && Object.keys(billingNumbers).length === 0)
    return {
      error: "Bitte mindestens eine Abrechnungsnummer eintragen (oder den Testmodus wählen).",
    };

  const existing = await withTenant(db, tenant.tenantId, (tx) => getShippingAccount(tx, "dhl"));
  const password =
    data.password ||
    (existing
      ? open(existing.secretEncrypted, "shipping_accounts.secret_encrypted", tenant.tenantId)
      : "");
  if (!data.sandbox && !password)
    return { error: "Bitte das Passwort des Systembenutzers eintragen." };

  // Prüfen: ein gebuchtes Produkt mit einer Probesendung im Prüfmodus (legt nichts an)
  const account = {
    publicKey: data.username,
    tenantId: tenant.tenantId,
    secretEncrypted: seal(password || "-", "shipping_accounts.secret_encrypted", tenant.tenantId),
    sandbox: data.sandbox,
    billingNumbers,
  };
  const product = DHL_PRODUCT_CODES.find((p) => dhlBillingNumber(account, p))!;
  const sender = {
    ...data.sender,
    email: data.sender.email || null,
    phone: data.sender.phone || null,
  };
  try {
    await dhlFor(account).validate({
      product,
      billingNumber: dhlBillingNumber(account, product)!,
      refNo: "Pruefung wawisys",
      shipper: sender,
      consignee: DHL_PRODUCTS[product].domestic ? sender : SAMPLE_ABROAD,
      weightGrams: Math.min(data.defaultWeight, DHL_PRODUCTS[product].maxGrams),
    });
  } catch (error) {
    if (error instanceof DhlError) return { error: error.message };
    throw error;
  }

  await withTenant(db, tenant.tenantId, async (tx) => {
    await connectShippingAccount(tx, tenant.tenantId, {
      provider: "dhl",
      publicKey: data.username || "Testmodus",
      secretEncrypted: account.secretEncrypted,
      keyHint: (data.username || "Test").slice(-4),
    });
    await updateDhlSettings(tx, {
      billingNumbers,
      sender: data.sender,
      sandbox: data.sandbox,
      labelFormat: data.labelFormat,
      packagingWeight: data.packagingWeight,
      defaultWeight: data.defaultWeight,
    });
  });
  revalidatePath("/einstellungen/versand");
  return { notice: data.sandbox ? "DHL im Testmodus verbunden." : "DHL verbunden und geprüft." };
}

export async function disconnectDhlAction(): Promise<void> {
  const { tenant } = await requirePermission("settings:write");
  await withTenant(db, tenant.tenantId, (tx) => disconnectShippingAccount(tx, "dhl"));
  revalidatePath("/einstellungen/versand");
}

/** Lieferschein (Versand ausbauen): an die Versandmail hängen, nach dem Versenden öffnen */
export async function saveDeliveryNoteAction(_prev: FormState, form: FormData): Promise<FormState> {
  const { tenant } = await requirePermission("settings:write");
  const parsed = z
    .object({ inMail: z.boolean(), afterShip: z.boolean() })
    .safeParse({ inMail: form.get("inMail") === "on", afterShip: form.get("afterShip") === "on" });
  if (!parsed.success) return { error: "Bitte die Einstellungen prüfen." };
  await withTenant(db, tenant.tenantId, (tx) => setDeliveryNoteSettings(tx, parsed.data));
  revalidatePath("/einstellungen/versand");
  return { notice: "Gespeichert." };
}
