import { lookup, Resolver } from "node:dns/promises";
import nodemailer from "nodemailer";
import type { MailServer, MailServerChecks } from "@wawisys/db";
import {
  evaluateDkim,
  evaluateDmarc,
  evaluateSpf,
  isPrivateAddress,
  mailDomain,
} from "@wawisys/db/mail-server";
import { env } from "./env";
import type { Mail } from "./mail";
import { open } from "./secret-box";

/*
 * Eigener Mailserver des Händlers (KI Automat Sprint 5): Newsletter und Angebotsmails gehen über
 * den SMTP seiner Domain. Verbunden wird zur geprüften IP (kein Umleiten auf interne Ziele per DNS),
 * TLS mit dem Hostnamen. Prüfung: Anmeldung, Testmail, SPF, DKIM, DMARC.
 */

const production = env.NODE_ENV === "production";
const TIMEOUT = 15_000;

export class MailServerError extends Error {}

/** Hostname → erste erlaubte IP; im Betrieb nie private oder interne Adressen */
export async function safeAddress(host: string): Promise<string> {
  let addresses: { address: string }[];
  try {
    addresses = await lookup(host, { all: true });
  } catch {
    throw new MailServerError(`Den Server „${host}“ gibt es nicht (DNS).`);
  }
  const allowed = production ? addresses.filter((a) => !isPrivateAddress(a.address)) : addresses;
  if (allowed.length === 0)
    throw new MailServerError(`„${host}“ zeigt auf eine interne Adresse – das ist nicht erlaubt.`);
  return allowed[0]!.address;
}

function transportFor(server: MailServer, address: string) {
  const local = !production && (server.host === "localhost" || isPrivateAddress(address));
  return nodemailer.createTransport({
    host: address,
    port: server.port,
    secure: server.port === 465,
    requireTLS: server.port !== 465 && !local,
    tls: { servername: server.host },
    // Lokal (Mailpit) ohne Anmeldung – Mailpit bietet sie nicht an
    auth: local
      ? undefined
      : {
          user: server.username,
          pass: open(server.passwordEncrypted, "mail_servers.password_encrypted", server.tenantId),
        },
    connectionTimeout: TIMEOUT,
    greetingTimeout: TIMEOUT,
    socketTimeout: TIMEOUT * 2,
  });
}

const reason = (error: unknown) => {
  if (!(error instanceof Error)) return String(error);
  const e = error as Error & { code?: string; responseCode?: number; response?: string };
  return [e.code, e.responseCode, e.response ?? e.message].filter(Boolean).join(" ").slice(0, 200);
};

/** Eine Mail über den eigenen Server; Absender ist die geprüfte Adresse des Händlers */
export async function sendViaServer(
  server: MailServer,
  mail: Omit<Mail, "fromName" | "channel">,
): Promise<void> {
  const transport = transportFor(server, await safeAddress(server.host));
  try {
    await transport.sendMail({
      from: { name: server.fromName, address: server.fromAddress },
      ...mail,
      attachments: mail.attachments?.map((a) => ({ ...a, content: Buffer.from(a.content) })),
    });
  } finally {
    transport.close();
  }
}

/** Mehrere Mails über eine Verbindung (Versand in Paketen) */
export async function withServer<T>(
  server: MailServer,
  fn: (send: (mail: Omit<Mail, "fromName" | "channel">) => Promise<void>) => Promise<T>,
): Promise<T> {
  const transport = transportFor(server, await safeAddress(server.host));
  try {
    return await fn(async (mail) => {
      await transport.sendMail({
        from: { name: server.fromName, address: server.fromAddress },
        ...mail,
        attachments: mail.attachments?.map((a) => ({ ...a, content: Buffer.from(a.content) })),
      });
    });
  } finally {
    transport.close();
  }
}

async function txt(resolver: Resolver, name: string): Promise<string[][]> {
  try {
    return await resolver.resolveTxt(name);
  } catch {
    return [];
  }
}

/** DNS der Absender-Domain: SPF, DKIM (Selektor), DMARC */
export async function checkDomain(
  domain: string,
  selector: string,
  resolver = new Resolver({ timeout: 5000, tries: 2 }),
): Promise<Pick<MailServerChecks, "spf" | "dkim" | "dmarc">> {
  const [spf, dkim, dmarc] = await Promise.all([
    txt(resolver, domain),
    txt(resolver, `${selector}._domainkey.${domain}`),
    txt(resolver, `_dmarc.${domain}`),
  ]);
  return {
    spf: evaluateSpf(domain, spf),
    dkim: evaluateDkim(domain, selector, dkim),
    dmarc: evaluateDmarc(domain, dmarc),
  };
}

/** Ganze Prüfung: Anmeldung, Testmail an `testTo`, DNS. Wirft nie – jedes Ergebnis steht im Punkt */
export async function checkMailServer(
  server: MailServer,
  testTo: string,
): Promise<MailServerChecks> {
  const checks: MailServerChecks = {};
  try {
    const transport = transportFor(server, await safeAddress(server.host));
    try {
      await transport.verify();
      checks.smtp = { ok: true, message: `Anmeldung an ${server.host}:${server.port} klappt.` };
      try {
        await transport.sendMail({
          from: { name: server.fromName, address: server.fromAddress },
          to: testTo,
          subject: "Testmail von wawisys – dein Mailserver ist verbunden",
          text: `Diese Mail kam über ${server.host} mit dem Absender ${server.fromAddress}. Newsletter und Angebotsmails gehen nach bestandener Prüfung genauso raus.`,
        });
        checks.testMail = { ok: true, message: `Testmail an ${testTo} verschickt.` };
      } catch (error) {
        checks.testMail = { ok: false, message: `Testmail abgelehnt: ${reason(error)}` };
      }
    } finally {
      transport.close();
    }
  } catch (error) {
    checks.smtp = {
      ok: false,
      message:
        error instanceof MailServerError
          ? error.message
          : `Anmeldung fehlgeschlagen: ${reason(error)}`,
    };
    checks.testMail = { ok: false, message: "Ohne Anmeldung keine Testmail." };
  }
  const domain = mailDomain(server.fromAddress);
  if (domain) Object.assign(checks, await checkDomain(domain, server.dkimSelector));
  return checks;
}
