"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { isAPIError } from "better-auth/api";
import { z } from "zod";
import {
  isBilling,
  isPlanId,
  isShopSlugTaken,
  isValidSlug,
  recordAcceptances,
  userExists,
} from "@wawisys/db";
import { LEGAL_VERSIONS } from "@wawisys/legal";
import { auth } from "@/lib/auth";
import { checkAuthLimit } from "@/lib/auth-limit";
import { safeNext } from "@/lib/oauth";
import { db } from "@/lib/db";
import { env } from "@/lib/env";

export interface FormState {
  error?: string;
  fieldErrors?: Record<string, string>;
  notice?: string;
  values?: Record<string, string>;
}

const email = z
  .email("Bitte eine gültige E-Mail-Adresse eingeben.")
  .transform((v) => v.toLowerCase());

export async function signInWithPassword(_prev: FormState, form: FormData): Promise<FormState> {
  const parsed = z
    .object({ email, password: z.string().min(1, "Bitte Passwort eingeben.") })
    .safeParse({ email: form.get("email"), password: form.get("password") });
  const values = { email: String(form.get("email") ?? "") };
  if (!parsed.success) return { error: parsed.error.issues[0]?.message, values };
  const limited = await checkAuthLimit("sign-in", parsed.data.email);
  if (limited) return { error: limited, values };

  try {
    await auth.api.signInEmail({ body: parsed.data, headers: await headers() });
  } catch (error) {
    if (isAPIError(error) && error.body?.code === "EMAIL_NOT_VERIFIED") {
      return {
        error:
          "Bitte bestätige zuerst deine E-Mail-Adresse – wir haben dir den Link erneut geschickt.",
        values,
      };
    }
    if (isAPIError(error)) return { error: "E-Mail-Adresse oder Passwort stimmen nicht.", values };
    throw error;
  }
  // Bei einer Anmeldung für Claude zurück zur OAuth-Anfrage, sonst ins Dashboard
  redirect(safeNext(form.get("next")));
}

export async function requestMagicLink(_prev: FormState, form: FormData): Promise<FormState> {
  const parsed = z.object({ email }).safeParse({ email: form.get("email") });
  const values = { email: String(form.get("email") ?? "") };
  if (!parsed.success) return { error: parsed.error.issues[0]?.message, values };
  const limited = await checkAuthLimit("magic-link", parsed.data.email);
  if (limited) return { error: limited, values };

  try {
    await auth.api.signInMagicLink({
      body: {
        email: parsed.data.email,
        callbackURL: safeNext(form.get("next")),
        errorCallbackURL: "/login?fehler=link",
      },
      headers: await headers(),
    });
  } catch (error) {
    if (!isAPIError(error)) throw error;
    // Dieselbe Antwort wie bei Erfolg: Ob es das Konto gibt, verrät die Seite nicht.
  }
  return {
    notice: "Falls es ein Konto zu dieser Adresse gibt, ist der Anmeldelink unterwegs.",
    values,
  };
}

/** Passwort vergessen: Link per Mail. Antwort immer gleich – sie verrät nicht, wer ein Konto hat. */
export async function requestPasswordReset(_prev: FormState, form: FormData): Promise<FormState> {
  const parsed = z.object({ email }).safeParse({ email: form.get("email") });
  const values = { email: String(form.get("email") ?? "") };
  if (!parsed.success) return { error: parsed.error.issues[0]?.message, values };
  const limited = await checkAuthLimit("password-reset", parsed.data.email);
  if (limited) return { error: limited, values };

  try {
    await auth.api.requestPasswordReset({
      body: { email: parsed.data.email },
      headers: await headers(),
    });
  } catch (error) {
    if (!isAPIError(error)) throw error;
  }
  return {
    notice:
      "Falls es ein Konto zu dieser Adresse gibt, ist der Link zum Zurücksetzen unterwegs. Er gilt 60 Minuten.",
    values,
  };
}

const newPassword = z
  .string()
  .min(10, "Das Passwort braucht mindestens 10 Zeichen.")
  .max(128, "Das Passwort darf höchstens 128 Zeichen haben.");

/** Neues Passwort mit dem Token aus der Mail. Danach sind alle Sitzungen abgemeldet. */
export async function resetPasswordWithToken(_prev: FormState, form: FormData): Promise<FormState> {
  const parsed = z
    .object({
      token: z.string().min(1, "Der Link ist unvollständig.").max(200),
      password: newPassword,
      confirm: z.string(),
    })
    .refine((v) => v.password === v.confirm, {
      message: "Die beiden Passwörter stimmen nicht überein.",
      path: ["confirm"],
    })
    .safeParse({
      token: form.get("token"),
      password: form.get("password"),
      confirm: form.get("confirm"),
    });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message };
  const limited = await checkAuthLimit("password-set", `token:${parsed.data.token}`);
  if (limited) return { error: limited };

  try {
    await auth.api.resetPassword({
      body: { token: parsed.data.token, newPassword: parsed.data.password },
      headers: await headers(),
    });
  } catch (error) {
    if (!isAPIError(error)) throw error;
    if (error.body?.code === "INVALID_TOKEN")
      return {
        error: "Der Link ist abgelaufen oder wurde schon benutzt. Fordere bitte einen neuen an.",
      };
    return { error: "Das Passwort konnte nicht gespeichert werden. Bitte erneut versuchen." };
  }
  redirect("/login?passwort=neu");
}

const signupSchema = z.object({
  companyName: z.string().trim().min(2, "Bitte den Firmennamen angeben.").max(120),
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .refine(isValidSlug, "3–40 Zeichen: Kleinbuchstaben, Ziffern und einzelne Bindestriche."),
  email,
  password: z.string().min(10, "Mindestens 10 Zeichen.").max(128),
  // Selbst gehostet gibt es keine AGB/AVV eines Cloud-Betreibers zu bestätigen
  acceptTerms: env.SELF_HOSTED
    ? z.string().optional()
    : z.literal("on", "Bitte AGB und Auftragsverarbeitungsvertrag akzeptieren."),
});

export async function signUp(_prev: FormState, form: FormData): Promise<FormState> {
  const raw = Object.fromEntries(form) as Record<string, string>;
  const values = {
    companyName: raw.companyName ?? "",
    slug: raw.slug ?? "",
    email: raw.email ?? "",
  };
  if (!env.SIGNUP_ENABLED) return { error: "Die Registrierung ist geschlossen.", values };
  const parsed = signupSchema.safeParse(raw);
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of parsed.error.issues) {
      const key = String(issue.path[0]);
      fieldErrors[key] ??= issue.message;
    }
    return { fieldErrors, values };
  }
  const data = parsed.data;
  const limited = await checkAuthLimit("sign-up", data.email);
  if (limited) return { error: limited, values };
  // Tarif aus dem Link der Website: nach der Bestätigung direkt zu Einstellungen → Abo-Tarif
  const callbackURL =
    isPlanId(raw.plan) && isBilling(raw.billing)
      ? `/einstellungen/tarif?plan=${raw.plan}&billing=${raw.billing}`
      : "/";
  if (await isShopSlugTaken(db, data.slug)) {
    return { fieldErrors: { slug: "Diese Shop-Adresse ist schon vergeben." }, values };
  }

  let userId: string;
  try {
    const result = await auth.api.signUpEmail({
      body: {
        name: data.email.split("@")[0] ?? data.email,
        email: data.email,
        password: data.password,
        signupCompany: data.companyName,
        signupSlug: data.slug,
        callbackURL,
      },
      headers: await headers(),
    });
    userId = result.user.id;
  } catch (error) {
    if (isAPIError(error))
      return { error: error.message || "Registrierung fehlgeschlagen.", values };
    throw error;
  }
  // Zustimmung mit Stand festhalten (AGB und AVV als Bestandteil, Unternehmereigenschaft).
  // Gab es die Adresse schon, liefert Better Auth eine erfundene Nutzer-ID (keine Auskunft, wer
  // ein Konto hat) – dann nichts speichern, sonst scheitert der Fremdschlüssel mit Fehlerseite.
  if (!env.SELF_HOSTED && (await userExists(db, userId))) {
    await recordAcceptances(db, userId, LEGAL_VERSIONS);
  }
  redirect(`/registrieren/pruefen?email=${encodeURIComponent(data.email)}`);
}

export async function signOut(form?: FormData): Promise<void> {
  await auth.api.signOut({ headers: await headers() });
  // Von einer Einladung aus: nach dem Anmelden mit der richtigen Adresse dorthin zurück
  const weiter = invitationPath(form?.get("weiter"));
  redirect(weiter ? `/login?weiter=${encodeURIComponent(weiter)}` : "/login");
}

/** Nur Einladungslinks sind als Ziel nach dem Anmelden erlaubt (neben der OAuth-Anfrage) */
function invitationPath(value: unknown): string | null {
  return typeof value === "string" && /^\/einladung\/[A-Za-z0-9_-]{43}$/.test(value) ? value : null;
}
