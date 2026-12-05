import nodemailer from "nodemailer";
import { env } from "./env";
import { isUndeliverable } from "./mail-rules";

const LOCAL_HOSTS = ["localhost", "127.0.0.1", "::1", "mailpit"];

const transport = nodemailer.createTransport({
  host: env.SMTP_HOST,
  port: env.SMTP_PORT,
  secure: env.SMTP_PORT === 465,
  // Außer lokal immer verschlüsselt (STARTTLS), sonst gingen Zugangsdaten im Klartext raus.
  requireTLS: env.SMTP_PORT !== 465 && !LOCAL_HOSTS.includes(env.SMTP_HOST),
  auth: env.SMTP_USER ? { user: env.SMTP_USER, pass: env.SMTP_PASSWORD } : undefined,
});

export interface Mail {
  to: string;
  subject: string;
  html: string;
  text: string;
  /** Anzeigename statt „wawisys“, z. B. der Shop; die Absenderadresse bleibt die eigene */
  fromName?: string;
  replyTo?: string;
  attachments?: { filename: string; content: Uint8Array; contentType: string }[];
}

export async function sendMail({ fromName, attachments, ...mail }: Mail): Promise<void> {
  // Adressen, die es nicht gibt, nicht anschreiben – lokal fängt Mailpit ohnehin alles ab
  if (!LOCAL_HOSTS.includes(env.SMTP_HOST) && isUndeliverable(mail.to)) {
    console.log(`[mail] übersprungen (Adresse gibt es nicht): ${mail.subject}`);
    return;
  }
  const address = /<([^>]+)>/.exec(env.MAIL_FROM)?.[1] ?? env.MAIL_FROM;
  const from = fromName ? { name: fromName, address } : env.MAIL_FROM;
  try {
    await transport.sendMail({
      from,
      ...mail,
      attachments: attachments?.map((a) => ({ ...a, content: Buffer.from(a.content) })),
    });
  } catch (error) {
    // Deutlich im Container-Log – Aufrufer wie Better Auth schlucken den Fehler sonst still.
    // Nur die Domain des Empfängers, keine vollständige Adresse.
    const domain = mail.to.split("@").pop()?.replace(/>$/, "") ?? "?";
    console.error(
      `[mail] Versand fehlgeschlagen („${mail.subject}“ an …@${domain}): ${smtpReason(error)}`,
    );
    throw error;
  }
}

function smtpReason(error: unknown): string {
  if (!(error instanceof Error)) return String(error);
  const e = error as Error & { code?: string; responseCode?: number; response?: string };
  return [e.code, e.responseCode, e.response ?? e.message].filter(Boolean).join(" ");
}

/**
 * Beim Start einmal prüfen, ob der SMTP-Server erreichbar ist und die Anmeldung klappt
 * (instrumentation.ts). Schlägt das fehl, kommen weder Bestätigungs- noch Anmeldemails an.
 */
export async function checkSmtp(): Promise<void> {
  try {
    await transport.verify();
    console.log(`[mail] SMTP ok (${env.SMTP_HOST}:${env.SMTP_PORT})`);
  } catch (error) {
    console.error(
      `[mail] SMTP nicht nutzbar (${env.SMTP_HOST}:${env.SMTP_PORT}): ${smtpReason(error)}`,
    );
  }
}

export function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

interface ButtonMail {
  heading: string;
  intro: string;
  button: string;
  url: string;
  outro: string;
}

/** Schlichte HTML-Mail mit einem Button und Text-Alternative. */
export function buttonMail(parts: ButtonMail): Pick<Mail, "html" | "text"> {
  const e = {
    heading: escapeHtml(parts.heading),
    intro: escapeHtml(parts.intro),
    button: escapeHtml(parts.button),
    url: escapeHtml(parts.url),
    outro: escapeHtml(parts.outro),
  };
  // E-Mail-Clients kennen keine CSS-Variablen; die Farben entsprechen @wawisys/ui/styles.css.
  /* eslint-disable no-restricted-syntax */
  const html = `<!doctype html>
<html lang="de"><body style="margin:0;padding:24px;background:#f7f8fa;font-family:system-ui,sans-serif;color:#1f2430">
<div style="max-width:480px;margin:0 auto;background:#fff;border-radius:16px;padding:32px">
<h1 style="margin:0 0 16px;font-size:20px">${e.heading}</h1>
<p style="margin:0 0 24px;line-height:1.5">${e.intro}</p>
<p style="margin:0 0 24px"><a href="${e.url}" style="display:inline-block;background:#0f8a5f;color:#fff;text-decoration:none;padding:12px 20px;border-radius:10px;font-weight:600">${e.button}</a></p>
<p style="margin:0;line-height:1.5;color:#6b7280;font-size:14px">${e.outro}</p>
</div></body></html>`;
  /* eslint-enable no-restricted-syntax */
  const text = `${parts.heading}\n\n${parts.intro}\n\n${parts.url}\n\n${parts.outro}`;
  return { html, text };
}
