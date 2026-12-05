import { notFound } from "next/navigation";
import { env } from "./env";
import { requireSession } from "./session";
import type { Session } from "./auth";

/*
 * Betreiber-Bereich (Sprint B): nur bestätigte Adressen aus OPERATOR_EMAILS. Für alle anderen gibt
 * es /betrieb nicht (404) – auch nicht als Hinweis, dass es ihn gibt.
 */

export function isOperator(session: Session | null): boolean {
  if (!session?.user.emailVerified) return false;
  return env.OPERATOR_EMAILS.includes(session.user.email.toLowerCase());
}

/** In jeder Seite und Server-Aktion unter /betrieb */
export async function requireOperator(): Promise<Session> {
  const session = await requireSession();
  if (!isOperator(session)) notFound();
  return session;
}
