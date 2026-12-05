import { and, inArray, sql, type SQL } from "drizzle-orm";
import type { Tx } from "../client.js";
import { customers, subscriptionContracts } from "../schema/index.js";
import { enqueueEvent } from "./webhooks.js";

/*
 * Mitgliedschaften (Sprint S8). Mitglied ist, wer ein Abo mit Mitglieds-Plan hat, das läuft oder
 * gekündigt noch läuft – nach dem Ende bis `access_until` (Ende der bezahlten Zeit). Pausiert oder
 * nach gescheiterter Zahlung: kein Mitglied. Zugeordnet wird über die E-Mail, wie im Kundenportal.
 * Alle Funktionen erwarten withTenant.
 */

/** Bedingung „dieses Abo macht gerade zum Mitglied“ */
export function memberContract(now: Date): SQL {
  const at = now.toISOString();
  // Gekündigt ohne offene Lieferung bzw. beendet: nur noch bis `access_until`
  return sql`jsonb_typeof(${subscriptionContracts.terms} -> 'membership') = 'object'
    and (${subscriptionContracts.status} = 'active'
      or (${subscriptionContracts.status} = 'cancelled' and ${subscriptionContracts.nextAt} is not null)
      or (${subscriptionContracts.status} in ('cancelled', 'ended')
        and ${subscriptionContracts.accessUntil} > ${at}::timestamptz))`;
}

/**
 * E-Mail des äußeren Kunden – ausdrücklich mit Tabellennamen, sonst schreibt drizzle in UPDATE
 * und einfachen Abfragen nur `"email"`, und das wäre in der Unterabfrage die des Abos.
 */
const CUSTOMER_EMAIL = sql.raw('"customers"."email"');

/** Bedingung für Kunden-Abfragen: Kunde ist gerade Mitglied */
export function customerIsMember(now: Date): SQL<boolean> {
  return sql<boolean>`exists (select 1 from ${subscriptionContracts}
    where lower(${subscriptionContracts.email}) = ${CUSTOMER_EMAIL} and ${memberContract(now)})`;
}

export interface Membership {
  /** Höchster Rabatt aller laufenden Mitgliedschaften der Adresse */
  percent: number;
  /** Abo-Nummern der Mitgliedschaften */
  contracts: number[];
}

/** Ist die Adresse gerade Mitglied? null = nein */
export async function membershipOf(
  tx: Tx,
  email: string,
  now = new Date(),
): Promise<Membership | null> {
  const rows = await tx
    .select({ number: subscriptionContracts.number, terms: subscriptionContracts.terms })
    .from(subscriptionContracts)
    .where(
      and(
        sql`lower(${subscriptionContracts.email}) = ${email.trim().toLowerCase()}`,
        memberContract(now),
      ),
    );
  if (rows.length === 0) return null;
  return {
    percent: Math.max(...rows.map((r) => r.terms.membership?.percent ?? 0)),
    contracts: rows.map((r) => r.number),
  };
}

/** Alle Adressen, die gerade Mitglied sind (Export) */
export async function memberEmails(tx: Tx, now = new Date()): Promise<Set<string>> {
  const rows = await tx
    .selectDistinct({ email: sql<string>`lower(${subscriptionContracts.email})` })
    .from(subscriptionContracts)
    .where(memberContract(now));
  return new Set(rows.map((r) => r.email));
}

/**
 * Merkmal „Mitglied“ an den Kunden nachziehen und jede Änderung per Webhook `customer.updated`
 * melden. Läuft mit dem stündlichen Planer und nach dem Abschluss; `emails` grenzt ein.
 */
export async function syncMembers(
  tx: Tx,
  tenantId: string,
  now = new Date(),
  emails?: string[],
): Promise<number> {
  if (emails && emails.length === 0) return 0;
  const member = customerIsMember(now);
  const changed = await tx
    .update(customers)
    .set({ member, updatedAt: now })
    .where(
      and(
        sql`${customers.member} <> ${member}`,
        emails ? inArray(customers.email, emails) : undefined,
      ),
    )
    .returning({ id: customers.id, member: customers.member });
  for (const row of changed) {
    await enqueueEvent(tx, tenantId, "customer.updated", {
      customer_id: row.id,
      created: false,
      member: row.member,
    });
  }
  return changed.length;
}
