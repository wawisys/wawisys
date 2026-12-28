"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import {
  deleteMailServer,
  getMailServer,
  saveMailServer,
  saveMailServerChecks,
  withTenant,
} from "@wawisys/db";
import { MAIL_PER_HOUR, mailServerProblem } from "@wawisys/db/mail-server";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { checkMailServer } from "@/lib/mail-server";
import { seal } from "@/lib/secret-box";
import { requirePermission } from "@/lib/session";

const PATH = "/einstellungen/e-mail";

export interface MailServerFormState {
  error?: string;
  notice?: string;
}

const formSchema = z.object({
  host: z.string().trim().min(1, "Server fehlt.").max(253),
  port: z.coerce.number({ message: "Port: bitte eine Zahl." }).int("Port: bitte eine ganze Zahl."),
  username: z.string().trim().min(1, "Benutzername fehlt.").max(254),
  password: z.string().max(500, "Passwort zu lang.").default(""),
  fromName: z.string().trim().min(1, "Absendername fehlt.").max(80),
  fromAddress: z.string().trim().min(3, "Absenderadresse fehlt.").max(254),
  dkimSelector: z.string().trim().min(1, "DKIM-Selektor fehlt.").max(63),
  perHour: z.coerce
    .number({ message: "Mails je Stunde: bitte eine Zahl." })
    .int()
    .min(MAIL_PER_HOUR.min)
    .max(MAIL_PER_HOUR.max, `Mails je Stunde: höchstens ${MAIL_PER_HOUR.max}.`),
});

/** Zugang speichern (settings:write). Leeres Passwort behält das gespeicherte. */
export async function saveMailServerAction(
  _prev: MailServerFormState,
  form: FormData,
): Promise<MailServerFormState> {
  const { session, tenant } = await requirePermission("settings:write");
  const parsed = formSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Angaben prüfen." };
  const { password, ...input } = parsed.data;
  const problem = mailServerProblem(input, env.NODE_ENV === "production");
  if (problem) return { error: problem };
  const error = await withTenant(db, tenant.tenantId, async (tx) => {
    if (!password && !(await getMailServer(tx))) return "Passwort fehlt.";
    await saveMailServer(
      tx,
      tenant.tenantId,
      {
        ...input,
        passwordEncrypted: password
          ? seal(password, "mail_servers.password_encrypted", tenant.tenantId)
          : null,
      },
      session.user.id,
    );
    return null;
  });
  if (error) return { error };
  revalidatePath(PATH);
  return { notice: "Gespeichert. Jetzt „Prüfen“, damit wawisys darüber versenden kann." };
}

/** Prüfen: Anmeldung, Testmail an mich, SPF, DKIM, DMARC (settings:write) */
export async function checkMailServerAction(): Promise<MailServerFormState> {
  const { session, tenant } = await requirePermission("settings:write");
  const server = await withTenant(db, tenant.tenantId, (tx) => getMailServer(tx));
  if (!server) return { error: "Erst den Zugang speichern." };
  const checks = await checkMailServer(server, session.user.email);
  const verified = await withTenant(db, tenant.tenantId, (tx) => saveMailServerChecks(tx, checks));
  revalidatePath(PATH);
  revalidatePath("/automat/mail");
  return verified
    ? { notice: "Alles geprüft – Newsletter und Angebotsmails gehen ab jetzt über deinen Server." }
    : { error: "Noch nicht alles bestanden – siehe Liste. Danach erneut prüfen." };
}

/** Zugang löschen: Versand fällt auf den Standard von wawisys zurück, Angebotsmails stehen */
export async function deleteMailServerAction(): Promise<void> {
  const { tenant } = await requirePermission("settings:write");
  await withTenant(db, tenant.tenantId, (tx) => deleteMailServer(tx));
  revalidatePath(PATH);
}
