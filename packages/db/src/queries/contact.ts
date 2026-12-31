import type { Tx } from "../client.js";
import { jobs } from "../schema/index.js";

/*
 * Kontaktformular im Shop (Abschnitt „Kontaktformular“, Sprint W9). Die Nachricht wird nicht als
 * eigener Datensatz gespeichert: Sie steht nur im Mail-Job und wird dort nach dem Versand an den
 * Händler entfernt (apps/admin/src/lib/jobs/contact-mail.ts).
 */

export const CONTACT_MAIL = "contact_notice";
export const CONTACT_MESSAGE_MIN = 10;
export const CONTACT_MESSAGE_MAX = 3000;
export const CONTACT_TOPIC_MAX = 80;

export interface ContactMessage {
  name: string;
  email: string;
  /** Ausgewähltes Thema, z. B. ein Modell; leer = keins */
  topic: string;
  message: string;
  /** Pfad der Seite im Shop, von der die Anfrage kommt */
  page: string;
}

/** Zeilenumbrüche und Steuerzeichen raus – für Felder, die in Betreff oder Absender landen */
export const singleLine = (value: string): string =>
  value
    .replace(/[\p{Cc}\p{Zl}\p{Zp}]+/gu, " ")
    .replace(/ {2,}/g, " ")
    .trim();

export async function enqueueContactMail(
  tx: Tx,
  tenantId: string,
  input: ContactMessage,
): Promise<void> {
  const contact: ContactMessage = {
    name: singleLine(input.name),
    email: input.email.trim().toLowerCase(),
    topic: singleLine(input.topic).slice(0, CONTACT_TOPIC_MAX),
    message: input.message.trim(),
    page: input.page.startsWith("/") ? singleLine(input.page).slice(0, 300) : "/",
  };
  await tx.insert(jobs).values({
    tenantId,
    type: "mail",
    status: "queued",
    payload: { template: CONTACT_MAIL, contact },
  });
}
