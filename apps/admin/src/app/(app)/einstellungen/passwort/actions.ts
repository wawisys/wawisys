"use server";

import { headers } from "next/headers";
import { isAPIError } from "better-auth/api";
import { z } from "zod";
import { auth, sendPasswordChangedMail } from "@/lib/auth";
import { checkAuthLimit } from "@/lib/auth-limit";
import { requireSession } from "@/lib/session";

export interface PasswordFormState {
  error?: string;
  notice?: string;
}

const schema = z
  .object({
    current: z.string().min(1, "Bitte das aktuelle Passwort eingeben.").max(128),
    password: z
      .string()
      .min(10, "Das neue Passwort braucht mindestens 10 Zeichen.")
      .max(128, "Das neue Passwort darf höchstens 128 Zeichen haben."),
    confirm: z.string(),
  })
  .refine((v) => v.password === v.confirm, {
    message: "Die beiden neuen Passwörter stimmen nicht überein.",
    path: ["confirm"],
  })
  .refine((v) => v.password !== v.current, {
    message: "Das neue Passwort muss sich vom aktuellen unterscheiden.",
    path: ["password"],
  });

/** Passwort ändern (angemeldet). Andere Geräte werden abgemeldet, dieses bleibt angemeldet. */
export async function changePasswordAction(
  _prev: PasswordFormState,
  form: FormData,
): Promise<PasswordFormState> {
  const session = await requireSession();
  const parsed = schema.safeParse({
    current: form.get("current"),
    password: form.get("password"),
    confirm: form.get("confirm"),
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message };
  const limited = await checkAuthLimit("password-set", session.user.email);
  if (limited) return { error: limited };

  try {
    await auth.api.changePassword({
      body: {
        currentPassword: parsed.data.current,
        newPassword: parsed.data.password,
        revokeOtherSessions: true,
      },
      headers: await headers(),
    });
  } catch (error) {
    if (!isAPIError(error)) throw error;
    if (error.body?.code === "INVALID_PASSWORD")
      return { error: "Das aktuelle Passwort stimmt nicht." };
    if (error.body?.code === "CREDENTIAL_ACCOUNT_NOT_FOUND")
      return {
        error:
          "Dein Konto hat noch kein Passwort. Melde dich ab und lege über „Passwort vergessen?“ eins fest.",
      };
    return { error: "Das Passwort konnte nicht geändert werden. Bitte erneut versuchen." };
  }
  // Passwort ist gespeichert; ein Fehler beim Hinweis protokolliert sendMail
  await sendPasswordChangedMail(session.user.email).catch(() => undefined);
  return { notice: "Dein Passwort ist geändert. Andere Geräte sind abgemeldet." };
}
