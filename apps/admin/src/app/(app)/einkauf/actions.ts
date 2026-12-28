"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { parseBestBefore } from "@wawisys/db/batches";
import {
  addPurchaseLine,
  closePurchaseOrder,
  createPurchaseOrder,
  deletePurchaseOrder,
  deleteSupplier,
  markPurchaseOrdered,
  NegativeStockError,
  parsePrice,
  PurchaseError,
  receivePurchaseOrder,
  removePurchaseLine,
  removeSupplierItem,
  saveSupplier,
  saveSupplierItem,
  setPurchaseOrderDetails,
  setCoverageDays,
  setSeasonal,
  setTargetStock,
  SetStockError,
  BatchError,
  updatePurchaseLine,
  withTenant,
  type Tx,
} from "@wawisys/db";
import type { FormState } from "../../(auth)/actions";
import { db } from "@/lib/db";
import { sendPurchaseOrder } from "@/lib/purchase-orders";
import { requirePermission } from "@/lib/session";

/*
 * Einkauf (Phase K): Lieferanten, Einkaufsdaten je Artikel, Bestellungen beim Lieferanten und
 * Wareneingang. Ändern braucht „purchasing:write“, der Wareneingang „stock:write“ (er bucht
 * Bestand) – so darf das Lager Ware annehmen, ohne Bestellungen anzulegen.
 */

function strings(form: FormData): Record<string, string> {
  return Object.fromEntries(
    [...form.entries()].filter((e): e is [string, string] => typeof e[1] === "string"),
  );
}

function fieldErrors(error: z.ZodError, values: Record<string, string>): FormState {
  const errors: Record<string, string> = {};
  for (const issue of error.issues) errors[String(issue.path[0])] ??= issue.message;
  return { fieldErrors: errors, error: "Bitte die markierten Felder prüfen.", values };
}

/** Fachliche Fehler (PurchaseError u. a.) als Meldung, alles andere wirft weiter */
async function run<T>(
  tenantId: string,
  fn: (tx: Tx) => Promise<T>,
): Promise<{ ok: true; value: T } | { ok: false; error: string }> {
  try {
    return { ok: true, value: await withTenant(db, tenantId, fn) };
  } catch (error) {
    if (
      error instanceof PurchaseError ||
      error instanceof SetStockError ||
      error instanceof BatchError
    )
      return { ok: false, error: error.message };
    if (error instanceof NegativeStockError)
      return { ok: false, error: "Der Bestand würde negativ." };
    throw error;
  }
}

const optionalInt = (min: number, max: number, message: string) =>
  z.string().transform((v, ctx) => {
    if (v.trim() === "") return null;
    const n = Number(v.trim());
    if (!Number.isInteger(n) || n < min || n > max) {
      ctx.addIssue({ code: "custom", message });
      return null;
    }
    return n;
  });

const quantity = z.coerce
  .number("Bitte eine Menge angeben.")
  .int("Nur ganze Stückzahlen.")
  .min(1, "Mindestens 1.")
  .max(1_000_000, "Höchstens 1.000.000.");

/** Netto-Einkaufspreis „4,50“ → 450 Cent; leer = unbekannt */
const optionalPrice = z.string().transform((v, ctx) => {
  if (v.trim() === "") return null;
  const cents = parsePrice(v);
  if (cents === null || cents < 0) {
    ctx.addIssue({ code: "custom", message: "Preis wie 4,50 eingeben oder leer lassen." });
    return null;
  }
  return cents;
});

const day = z
  .string()
  .trim()
  .transform((v, ctx) => {
    if (v === "") return null;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(v) || Number.isNaN(Date.parse(`${v}T12:00:00Z`))) {
      ctx.addIssue({ code: "custom", message: "Datum prüfen." });
      return null;
    }
    return v;
  });

function revalidateOrder(id?: string) {
  revalidatePath("/einkauf");
  if (id) revalidatePath(`/einkauf/${id}`);
}

// ------------------------------------------------------------------ Lieferanten

const supplierSchema = z.object({
  id: z.uuid().optional(),
  name: z.string().trim().min(1, "Bitte einen Namen angeben.").max(200, "Höchstens 200 Zeichen."),
  contactName: z.string().trim().max(200, "Höchstens 200 Zeichen."),
  email: z
    .string()
    .trim()
    .transform((v) => (v === "" ? null : v.toLowerCase()))
    .pipe(z.email("Bitte eine gültige E-Mail-Adresse eingeben.").nullable()),
  phone: z.string().trim().max(50, "Höchstens 50 Zeichen."),
  customerNumber: z.string().trim().max(100, "Höchstens 100 Zeichen."),
  street: z.string().trim().max(200, "Höchstens 200 Zeichen."),
  postalCode: z.string().trim().max(20, "Höchstens 20 Zeichen."),
  city: z.string().trim().max(100, "Höchstens 100 Zeichen."),
  country: z
    .string()
    .trim()
    .transform((v) => (v === "" ? "DE" : v.toUpperCase()))
    .pipe(z.string().regex(/^[A-Z]{2}$/, "Ländercode mit zwei Buchstaben, z. B. DE oder AT.")),
  leadTimeDays: optionalInt(0, 365, "Ganze Tage von 0 bis 365 oder leer lassen."),
  notes: z.string().trim().max(5000, "Höchstens 5.000 Zeichen."),
  active: z.boolean(),
});

export async function saveSupplierAction(_prev: FormState, form: FormData): Promise<FormState> {
  const { tenant } = await requirePermission("purchasing:write");
  const values = strings(form);
  const parsed = supplierSchema.safeParse({
    id: values.id || undefined,
    name: values.name ?? "",
    contactName: values.contactName ?? "",
    email: values.email ?? "",
    phone: values.phone ?? "",
    customerNumber: values.customerNumber ?? "",
    street: values.street ?? "",
    postalCode: values.postalCode ?? "",
    city: values.city ?? "",
    country: values.country ?? "",
    leadTimeDays: values.leadTimeDays ?? "",
    notes: values.notes ?? "",
    active: values.active === "on",
  });
  if (!parsed.success) return fieldErrors(parsed.error, values);
  const result = await run(tenant.tenantId, (tx) => saveSupplier(tx, tenant.tenantId, parsed.data));
  if (!result.ok) return { error: result.error, values };
  revalidatePath("/einkauf", "layout");
  if (parsed.data.id) return { notice: "Gespeichert." };
  redirect(`/einkauf/lieferanten/${result.value}`);
}

export async function deleteSupplierAction(_prev: FormState, form: FormData): Promise<FormState> {
  const { tenant } = await requirePermission("purchasing:write");
  const id = z.uuid().safeParse(form.get("id"));
  if (!id.success) return { error: "Lieferant nicht gefunden." };
  const result = await run(tenant.tenantId, (tx) => deleteSupplier(tx, id.data));
  if (!result.ok) return { error: result.error };
  revalidatePath("/einkauf", "layout");
  redirect("/einkauf/lieferanten");
}

// ------------------------------------------------------------------ Einkaufsdaten je Artikel

const itemSchema = z.object({
  supplierId: z.uuid("Bitte einen Lieferanten wählen."),
  variantId: z.uuid("Bitte einen Artikel wählen."),
  supplierSku: z.string().trim().max(100, "Höchstens 100 Zeichen."),
  purchasePrice: optionalPrice,
  minQuantity: z.string().transform((v, ctx) => {
    if (v.trim() === "") return 1;
    const n = Number(v.trim());
    if (!Number.isInteger(n) || n < 1 || n > 100_000) {
      ctx.addIssue({ code: "custom", message: "Ganze Zahl von 1 bis 100.000." });
      return 1;
    }
    return n;
  }),
  shelfLifeDays: z.string().transform((v, ctx) => {
    if (v.trim() === "") return null;
    const n = Number(v.trim());
    if (!Number.isInteger(n) || n < 1 || n > 3650) {
      ctx.addIssue({ code: "custom", message: "Ganze Zahl von 1 bis 3650 Tagen." });
      return null;
    }
    return n;
  }),
  preferred: z.boolean(),
});

export async function saveSupplierItemAction(_prev: FormState, form: FormData): Promise<FormState> {
  const { tenant } = await requirePermission("purchasing:write");
  const values = strings(form);
  const parsed = itemSchema.safeParse({
    supplierId: values.supplierId ?? "",
    variantId: values.variantId ?? "",
    supplierSku: values.supplierSku ?? "",
    purchasePrice: values.purchasePrice ?? "",
    minQuantity: values.minQuantity ?? "",
    shelfLifeDays: values.shelfLifeDays ?? "",
    preferred: values.preferred === "on",
  });
  if (!parsed.success) return fieldErrors(parsed.error, values);
  const result = await run(tenant.tenantId, (tx) =>
    saveSupplierItem(tx, tenant.tenantId, parsed.data),
  );
  if (!result.ok) return { error: result.error, values };
  revalidatePath(`/einkauf/lieferanten/${parsed.data.supplierId}`);
  revalidatePath(`/lager/${parsed.data.variantId}`);
  revalidatePath("/einkauf/vorschlag");
  return { notice: "Gespeichert." };
}

export async function removeSupplierItemAction(form: FormData): Promise<void> {
  const { tenant } = await requirePermission("purchasing:write");
  const id = z.uuid().safeParse(form.get("id"));
  if (!id.success) return;
  await withTenant(db, tenant.tenantId, (tx) => removeSupplierItem(tx, id.data));
  revalidatePath("/einkauf", "layout");
  revalidatePath("/lager", "layout");
}

const targetSchema = z.object({
  variantId: z.uuid(),
  target: z.union([z.literal(""), z.coerce.number().int().min(0).max(1_000_000)]),
});

/** Zielbestand („auffüllen bis“) – leer = doppelter Mindestbestand */
export async function setTargetStockAction(variantId: string, value: string): Promise<boolean> {
  const { tenant } = await requirePermission("purchasing:write");
  const parsed = targetSchema.safeParse({ variantId, target: value.trim() });
  if (!parsed.success) return false;
  const target = parsed.data.target === "" ? null : parsed.data.target;
  await withTenant(db, tenant.tenantId, (tx) => setTargetStock(tx, parsed.data.variantId, target));
  revalidatePath("/einkauf/vorschlag");
  return true;
}

/**
 * Einstellungen des Bestellvorschlags: Reichweite nach dem Eintreffen (K3) und Saison aus dem
 * Vorjahr (K7)
 */
export async function setCoverageAction(_prev: FormState, form: FormData): Promise<FormState> {
  const { tenant } = await requirePermission("purchasing:write");
  const days = z.coerce
    .number({ error: "Bitte eine Reichweite wählen." })
    .int("Bitte eine Reichweite wählen.")
    .safeParse(form.get("coverageDays"));
  if (!days.success) return { error: days.error.issues[0]!.message };
  const seasonal = form.get("seasonal") === "on";
  const result = await run(tenant.tenantId, async (tx) => {
    await setCoverageDays(tx, tenant.tenantId, days.data);
    await setSeasonal(tx, tenant.tenantId, seasonal);
  });
  if (!result.ok) return { error: result.error };
  revalidatePath("/einkauf", "layout");
  return { notice: "Einstellungen gespeichert." };
}

// ------------------------------------------------------------------ Bestellungen

/**
 * Neue Bestellung beim Lieferanten – leer (aus „Neue Bestellung“) oder mit Positionen aus dem
 * Bestellvorschlag (Felder `variant` und `qty-<variantId>`, Menge 0 = weglassen).
 */
export async function createPurchaseOrderAction(
  _prev: FormState,
  form: FormData,
): Promise<FormState> {
  const { session, tenant } = await requirePermission("purchasing:write");
  const supplierId = z.uuid().safeParse(form.get("supplierId"));
  if (!supplierId.success) return { error: "Bitte einen Lieferanten wählen." };
  const lines: { variantId: string; quantity: number }[] = [];
  for (const raw of form.getAll("variant")) {
    const variantId = z.uuid().safeParse(raw);
    if (!variantId.success) continue;
    const value = String(form.get(`qty-${variantId.data}`) ?? "").trim();
    if (value === "" || value === "0") continue;
    const parsed = quantity.safeParse(value);
    if (!parsed.success) return { error: `Menge prüfen: ${parsed.error.issues[0]?.message}` };
    lines.push({ variantId: variantId.data, quantity: parsed.data });
  }
  if (form.getAll("variant").length > 0 && lines.length === 0)
    return { error: "Mindestens eine Menge angeben." };
  const result = await run(tenant.tenantId, (tx) =>
    createPurchaseOrder(tx, tenant.tenantId, {
      supplierId: supplierId.data,
      lines,
      userId: session.user.id,
    }),
  );
  if (!result.ok) return { error: result.error };
  revalidatePath("/einkauf", "layout");
  redirect(`/einkauf/${result.value.id}`);
}

export async function addPurchaseLineAction(_prev: FormState, form: FormData): Promise<FormState> {
  const { tenant } = await requirePermission("purchasing:write");
  const values = strings(form);
  const parsed = z
    .object({
      orderId: z.uuid(),
      variantId: z.uuid("Bitte einen Artikel wählen."),
      quantity,
    })
    .safeParse(values);
  if (!parsed.success) return fieldErrors(parsed.error, values);
  const { orderId, ...line } = parsed.data;
  const result = await run(tenant.tenantId, (tx) =>
    addPurchaseLine(tx, tenant.tenantId, orderId, line),
  );
  if (!result.ok) return { error: result.error, values };
  revalidateOrder(orderId);
  return { notice: "Hinzugefügt." };
}

export async function updatePurchaseLineAction(
  _prev: FormState,
  form: FormData,
): Promise<FormState> {
  const { tenant } = await requirePermission("purchasing:write");
  const values = strings(form);
  const parsed = z
    .object({ orderId: z.uuid(), lineId: z.uuid(), quantity, price: optionalPrice })
    .safeParse({ ...values, price: values.price ?? "" });
  if (!parsed.success) return fieldErrors(parsed.error, values);
  const { orderId, lineId, ...rest } = parsed.data;
  const result = await run(tenant.tenantId, (tx) => updatePurchaseLine(tx, lineId, rest));
  if (!result.ok) return { error: result.error, values };
  revalidateOrder(orderId);
  return { notice: "Gespeichert." };
}

export async function removePurchaseLineAction(form: FormData): Promise<void> {
  const { tenant } = await requirePermission("purchasing:write");
  const ids = z.object({ orderId: z.uuid(), lineId: z.uuid() }).safeParse(strings(form));
  if (!ids.success) return;
  await run(tenant.tenantId, (tx) => removePurchaseLine(tx, ids.data.lineId));
  revalidateOrder(ids.data.orderId);
}

export async function savePurchaseDetailsAction(
  _prev: FormState,
  form: FormData,
): Promise<FormState> {
  const { tenant } = await requirePermission("purchasing:write");
  const values = strings(form);
  const parsed = z
    .object({
      orderId: z.uuid(),
      note: z.string().trim().max(5000, "Höchstens 5.000 Zeichen."),
      expectedAt: day,
      warehouseId: z
        .string()
        .transform((v) => (v === "" ? null : v))
        .pipe(z.uuid().nullable()),
      showPrices: z.boolean(),
    })
    .safeParse({
      orderId: values.orderId,
      note: values.note ?? "",
      expectedAt: values.expectedAt ?? "",
      warehouseId: values.warehouseId ?? "",
      showPrices: values.showPrices === "on",
    });
  if (!parsed.success) return fieldErrors(parsed.error, values);
  const { orderId, ...details } = parsed.data;
  const result = await run(tenant.tenantId, (tx) => setPurchaseOrderDetails(tx, orderId, details));
  if (!result.ok) return { error: result.error, values };
  revalidateOrder(orderId);
  return { notice: "Gespeichert." };
}

/** Status-Schritte einer Bestellung: bestellt, abschließen, Entwurf löschen */
export async function purchaseStepAction(_prev: FormState, form: FormData): Promise<FormState> {
  const { tenant } = await requirePermission("purchasing:write");
  const parsed = z
    .object({ orderId: z.uuid(), step: z.enum(["ordered", "close", "delete"]) })
    .safeParse(strings(form));
  if (!parsed.success) return { error: "Bestellung nicht gefunden." };
  const { orderId, step } = parsed.data;
  const result = await run(tenant.tenantId, async (tx) => {
    if (step === "ordered") await markPurchaseOrdered(tx, orderId);
    else if (step === "close") await closePurchaseOrder(tx, orderId);
    else await deletePurchaseOrder(tx, orderId);
  });
  if (!result.ok) return { error: result.error };
  revalidateOrder(orderId);
  if (step === "delete") redirect("/einkauf");
  return {};
}

/** Bestellung mit PDF per Mail an den Lieferanten; ein Entwurf gilt danach als bestellt */
export async function sendPurchaseOrderAction(
  _prev: FormState,
  form: FormData,
): Promise<FormState> {
  const { tenant } = await requirePermission("purchasing:write");
  const orderId = z.uuid().safeParse(form.get("orderId"));
  if (!orderId.success) return { error: "Bestellung nicht gefunden." };
  try {
    const to = await sendPurchaseOrder(tenant.tenantId, tenant.name, orderId.data);
    revalidateOrder(orderId.data);
    return { notice: `Bestellung an ${to} geschickt – eine Kopie geht an deine Firmenadresse.` };
  } catch (error) {
    if (error instanceof PurchaseError) return { error: error.message };
    console.error("[einkauf] Bestellung senden fehlgeschlagen", error);
    return { error: "Die Mail ließ sich nicht verschicken. Bitte später noch einmal versuchen." };
  }
}

/** Wareneingang: Felder `recv-<lineId>` mit der gelieferten Menge (leer/0 = nichts) */
export async function receivePurchaseAction(_prev: FormState, form: FormData): Promise<FormState> {
  const { session, tenant } = await requirePermission("stock:write");
  await requirePermission("purchasing:read");
  const values = strings(form);
  const orderId = z.uuid().safeParse(values.orderId);
  if (!orderId.success) return { error: "Bestellung nicht gefunden." };
  const warehouseId = z.uuid().safeParse(values.warehouseId);
  const lines: {
    lineId: string;
    quantity: number;
    batch: { number: string; bestBefore: string | null } | null;
  }[] = [];
  const errors: Record<string, string> = {};
  for (const [key, value] of Object.entries(values)) {
    if (!key.startsWith("recv-")) continue;
    const lineId = z.uuid().safeParse(key.slice(5));
    if (!lineId.success || value.trim() === "" || value.trim() === "0") continue;
    const parsed = quantity.safeParse(value.trim());
    // Charge und MHD (M2), nur bei Artikeln mit Chargenpflicht im Formular
    const number = (values[`batch-${lineId.data}`] ?? "").trim().replace(/\s+/g, " ");
    const bestBefore = parseBestBefore(values[`mhd-${lineId.data}`] ?? "");
    if (!parsed.success) errors[key] = parsed.error.issues[0]?.message ?? "Menge prüfen.";
    else if (number.length > 40) errors[`batch-${lineId.data}`] = "Höchstens 40 Zeichen.";
    else if (bestBefore === "invalid") errors[`mhd-${lineId.data}`] = "Datum, z. B. 31.12.2027.";
    else
      lines.push({
        lineId: lineId.data,
        quantity: parsed.data,
        batch: number ? { number, bestBefore } : null,
      });
  }
  if (Object.keys(errors).length > 0)
    return { fieldErrors: errors, error: "Bitte die markierten Felder prüfen.", values };
  if (lines.length === 0)
    return { error: "Bitte mindestens eine gelieferte Menge eintragen.", values };
  const result = await run(tenant.tenantId, (tx) =>
    receivePurchaseOrder(tx, tenant.tenantId, orderId.data, {
      lines,
      warehouseId: warehouseId.success ? warehouseId.data : null,
      userId: session.user.id,
    }),
  );
  if (!result.ok) return { error: result.error, values };
  revalidateOrder(orderId.data);
  revalidatePath("/lager", "layout");
  revalidatePath("/artikel", "layout");
  revalidatePath("/");
  const count = lines.reduce((sum, l) => sum + l.quantity, 0);
  // Vollständig geliefert: Das Formular verschwindet, die Meldung steht dann auf der Seite
  if (result.value === "done") redirect(`/einkauf/${orderId.data}?geliefert=${count}`);
  return { notice: `${count} Stück eingebucht. Der Rest ist noch offen.` };
}
