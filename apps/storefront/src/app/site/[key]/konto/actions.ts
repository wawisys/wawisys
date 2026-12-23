"use server";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import {
  AccountError,
  clientIp,
  closeAccount,
  consumePortalLink,
  endPortalSession,
  loginWithPassword,
  PASSWORD_MAX,
  requestAccountLink,
  saveAccountProfile,
  setAccountPassword,
  takeToken,
  withTenant,
  type Address,
} from "@wawisys/db";
import { db } from "@/lib/db";
import { getFront } from "@/lib/front";
import { accountSession, isReturnPath, PORTAL_COOKIE_OPTIONS, portalCookie } from "@/lib/portal";

/*
 * Kundenkonto im Shop (Sprint C11): Anmelden mit Passwort, Anmeldelink per Mail (auch zum
 * Anlegen und bei vergessenem Passwort), Passwort, Name und Adressen, Abmelden, Konto schließen.
 */

export interface FormState {
  error?: string;
  notice?: string;
  sent?: boolean;
  email?: string;
  fieldErrors?: Record<string, string>;
}

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

async function context() {
  const head = await headers();
  const key = head.get("x-shop-key");
  const front = key ? await getFront(key) : null;
  return { front, base: head.get("x-shop-base") ?? "", ip: clientIp(head.get("x-real-ip")) };
}

const emailSchema = z.email("Bitte gib eine gültige E-Mail-Adresse an.").max(200);

const target = (form: FormData) => {
  const next = String(form.get("weiter") ?? "");
  return isReturnPath(next) ? next : "/konto";
};

/** Mit E-Mail und Passwort anmelden. Bremse je IP und je Adresse gegen Durchprobieren. */
export async function loginAction(_prev: FormState, form: FormData): Promise<FormState> {
  const email = emailSchema.safeParse(String(form.get("email") ?? "").trim());
  const password = String(form.get("password") ?? "");
  if (!email.success) return { error: email.error.issues[0]!.message };
  const address = email.data.toLowerCase();
  if (!password || password.length > PASSWORD_MAX) {
    return { error: "Bitte gib dein Passwort ein.", email: address };
  }
  const { front, base, ip } = await context();
  if (!front) return { error: "Shop nicht gefunden." };
  const key = `account-login:${front.shop.shopId}`;
  if (
    (ip && takeToken(`${key}:ip:${ip}`, 30, Date.now(), 15 * MINUTE) !== true) ||
    takeToken(`${key}:mail:${address}`, 10, Date.now(), 15 * MINUTE) !== true
  ) {
    return {
      error: "Zu viele Versuche. Bitte warte eine Viertelstunde oder melde dich per Link an.",
      email: address,
    };
  }
  const session = await withTenant(db, front.shop.tenantId, (tx) =>
    loginWithPassword(tx, front.shop.tenantId, address, password),
  );
  if (!session) {
    return { error: "E-Mail-Adresse oder Passwort stimmen nicht.", email: address };
  }
  (await cookies()).set(portalCookie(front.shop.shopId), session, PORTAL_COOKIE_OPTIONS);
  redirect(`${base}${target(form)}`);
}

/**
 * Anmeldelink per Mail – zum Anlegen des Kontos, bei vergessenem Passwort oder statt Passwort.
 * Antwortet immer gleich; Bremse je IP und je Adresse gegen Mail-Flut.
 */
export async function requestLinkAction(_prev: FormState, form: FormData): Promise<FormState> {
  const email = emailSchema.safeParse(String(form.get("email") ?? "").trim());
  if (!email.success) return { error: email.error.issues[0]!.message };
  const address = email.data.toLowerCase();
  const { front, ip } = await context();
  if (!front) return { error: "Shop nicht gefunden." };
  // Dieselbe Bremse wie im Abo-Portal (S4): beide verschicken Anmeldelinks
  const key = `portal-link:${front.shop.shopId}`;
  if (
    (ip && takeToken(`${key}:ip:${ip}`, 10, Date.now(), HOUR) !== true) ||
    takeToken(`${key}:mail:${address}`, 3, Date.now(), HOUR) !== true
  ) {
    return {
      error: "Zu viele Anfragen. Bitte versuche es in einer Stunde noch einmal.",
      email: address,
    };
  }
  await withTenant(db, front.shop.tenantId, (tx) =>
    requestAccountLink(tx, front.shop.tenantId, address),
  );
  return { sent: true, email: address };
}

/**
 * Anmeldelink einlösen – erst mit dem Knopf auf der Bestätigungsseite, damit Mail-Scanner, die
 * Links vorab öffnen, ihn nicht verbrauchen.
 */
export async function confirmLinkAction(form: FormData): Promise<void> {
  const { front, base } = await context();
  if (!front) redirect(`${base}/`);
  const token = String(form.get("token") ?? "");
  const session = await withTenant(db, front.shop.tenantId, (tx) =>
    consumePortalLink(tx, front.shop.tenantId, token),
  );
  if (!session) redirect(`${base}/konto?link=ungueltig`);
  (await cookies()).set(portalCookie(front.shop.shopId), session, PORTAL_COOKIE_OPTIONS);
  redirect(`${base}${target(form)}`);
}

/** Passwort festlegen (nach dem ersten Link) oder ändern */
export async function passwordAction(_prev: FormState, form: FormData): Promise<FormState> {
  const { front, base } = await context();
  const session = front ? await accountSession(front) : null;
  if (!front || !session) return { error: "Bitte melde dich erneut an." };
  const password = String(form.get("password") ?? "");
  if (password !== String(form.get("password2") ?? "")) {
    return {
      fieldErrors: { password2: "Die beiden Passwörter sind nicht gleich." },
      error: "Bitte prüfe deine Eingaben.",
    };
  }
  try {
    await withTenant(db, front.shop.tenantId, (tx) =>
      setAccountPassword(tx, front.shop.tenantId, session.email, {
        password,
        current: String(form.get("current") ?? "") || undefined,
        session: session.session,
        method: session.method,
        sessionStartedAt: session.createdAt,
      }),
    );
  } catch (error) {
    if (error instanceof AccountError) return { error: error.message };
    throw error;
  }
  // Zurück zur Kasse o. Ä. oder ins Konto mit Hinweis (die Seite zeigt dann das ganze Konto)
  const next = String(form.get("weiter") ?? "");
  redirect(
    isReturnPath(next) && next !== "/konto"
      ? `${base}${next}`
      : `${base}/konto?passwort=gespeichert`,
  );
}

const text = (max: number) => z.string().trim().max(max);
const required = (max: number, message: string) => text(max).min(1, message);

const addressFields = (prefix: string) => ({
  [`${prefix}Name`]: required(120, "Bitte gib einen Namen an."),
  [`${prefix}Company`]: text(120),
  [`${prefix}Street`]: required(120, "Bitte gib Straße und Hausnummer an."),
  [`${prefix}Street2`]: text(120),
  [`${prefix}PostalCode`]: required(12, "Bitte gib die Postleitzahl an."),
  [`${prefix}City`]: required(80, "Bitte gib den Ort an."),
  [`${prefix}Country`]: z.string().regex(/^[A-Z]{2}$/, "Bitte wähle ein Land."),
});

const profileBase = z.object({
  firstName: text(80),
  lastName: required(80, "Bitte gib deinen Nachnamen an."),
  phone: text(40),
  separateShipping: z.string().optional(),
  ...addressFields("bill"),
});
const profileWithShipping = profileBase.extend(addressFields("ship"));

function toAddress(data: Record<string, string | undefined>, prefix: string): Address {
  const v = (k: string) => data[`${prefix}${k}`] || undefined;
  return {
    name: v("Name")!,
    company: v("Company"),
    street: v("Street")!,
    street2: v("Street2"),
    postalCode: v("PostalCode")!,
    city: v("City")!,
    country: v("Country")!,
  };
}

/** Name, Telefon und Adressen – die Kasse füllt sie danach vor */
export async function profileAction(_prev: FormState, form: FormData): Promise<FormState> {
  const { front } = await context();
  const session = front ? await accountSession(front) : null;
  if (!front || !session) return { error: "Bitte melde dich erneut an." };
  const raw = Object.fromEntries(
    [...form.entries()].map(([k, v]) => [k, typeof v === "string" ? v : ""]),
  );
  const schema = raw.separateShipping ? profileWithShipping : profileBase;
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of parsed.error.issues) {
      const name = String(issue.path[0]);
      fieldErrors[name] ??= issue.message;
    }
    return { error: "Bitte prüfe die markierten Felder.", fieldErrors };
  }
  const data = parsed.data as Record<string, string | undefined>;
  const billing = toAddress(data, "bill");
  await withTenant(db, front.shop.tenantId, (tx) =>
    saveAccountProfile(tx, front.shop.tenantId, session.email, {
      firstName: data.firstName ?? "",
      lastName: data.lastName ?? "",
      company: billing.company ?? null,
      phone: data.phone || null,
      billingAddress: billing,
      shippingAddress: data.separateShipping ? toAddress(data, "ship") : null,
    }),
  );
  return { notice: "Gespeichert. In der Kasse sind deine Adressen jetzt vorausgefüllt." };
}

export async function logoutAction(): Promise<void> {
  const { front, base } = await context();
  if (front) {
    const jar = await cookies();
    const name = portalCookie(front.shop.shopId);
    const session = jar.get(name)?.value;
    if (session) await withTenant(db, front.shop.tenantId, (tx) => endPortalSession(tx, session));
    jar.delete(name);
  }
  redirect(`${base}/konto`);
}

/** Konto schließen: Passwort weg, überall abgemeldet. Bestellungen bleiben beim Shop. */
export async function closeAccountAction(_prev: FormState, form: FormData): Promise<FormState> {
  const { front, base } = await context();
  const session = front ? await accountSession(front) : null;
  if (!front || !session) return { error: "Bitte melde dich erneut an." };
  if (form.get("confirm") !== "on") {
    return { error: "Bitte bestätige, dass du dein Konto schließen möchtest." };
  }
  await withTenant(db, front.shop.tenantId, (tx) => closeAccount(tx, session.email));
  (await cookies()).delete(portalCookie(front.shop.shopId));
  redirect(`${base}/konto?geschlossen=1`);
}
