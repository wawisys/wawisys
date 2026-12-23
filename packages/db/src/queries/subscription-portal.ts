import { createHash, randomBytes } from "node:crypto";
import { invoiceCustomer } from "./invoicing.js";
import { and, asc, desc, eq, gt, inArray, isNull, max, sql, type SQL } from "drizzle-orm";
import type { Tx } from "../client.js";
import { formatPrice, UNLIMITED_STOCK, variantLabel } from "../catalog-rules.js";
import {
  jobs,
  orders,
  products,
  sellingPlanAssignments,
  sellingPlans,
  subscriptionOneTimeItems,
  variants,
  subscriptionContracts,
  subscriptionCycles,
  subscriptionEvents,
  subscriptionLines,
  subscriptionPortalSessions,
  subscriptionPortalTokens,
  type Address,
} from "../schema/index.js";
import {
  atBerlinDay,
  berlinDay,
  describeDays,
  describeDiscount,
  describeInterval,
  intervalDays,
  OTHER_REASON,
  snapToSchedule,
  type CustomerAction,
  type IntervalUnit,
  type RetentionDiscount,
  type RetentionOffer,
  type RetentionOfferType,
} from "../subscription-rules.js";
import {
  getCancelReasons,
  getSubscriptionSettings,
  plansForVariant,
  planTerms,
  type SubscriptionSettings,
} from "./selling-plans.js";
import { boxLabel, type BoxItem } from "../box-rules.js";
import { BoxError, boxOfVariant, boxOptions, resolveSelection, type BoxOption } from "./boxes.js";
import { membershipOf } from "./membership.js";
import { stockForVariants } from "./stock.js";
import { membersOnlyProduct } from "./storefront.js";
import {
  createSubscriptionCancellation,
  type CancellationResult,
  type SubscriptionContract,
} from "./subscription-contracts.js";
import { cycleDate, enqueueSubscriptionMail, renewalQuote } from "./subscription-renewals.js";
import { recordSubscriptionEvent } from "./subscription-events.js";

/*
 * Kundenportal (Sprint S4, docs/ABOS.md): Anmelden per Link aus der Mail, ohne Passwort, auch für
 * Gastkunden. Eine Sitzung gilt für alle Abos der Adresse bei dieser Firma. Jede Änderung landet im
 * Verlauf als „durch Kunde“, der Kunde bekommt eine Bestätigung. Alle Funktionen erwarten
 * withTenant.
 */

export const PORTAL_LINK_MINUTES = 30;
/** Angemeldet bleiben (Kundenkonto, C11; Len 23.12.: 30 Tage) – für Abo-Portal und Konto */
export const PORTAL_SESSION_HOURS = 30 * 24;

export class PortalError extends Error {}

/**
 * Wer ändert: der Kunde im Portal oder der Händler im Admin (S5). Der Händler ist nicht an die
 * erlaubten Kundenaktionen und Grenzen gebunden; im Verlauf steht „durch Händler“.
 */
export type Actor =
  /** `offer`: angenommenes Rückhalteangebot (S6) – vom Händler angeboten, also ohne seine Grenzen */
  { by: "customer"; offer?: boolean } | { by: "merchant"; userId: string };
const CUSTOMER: Actor = { by: "customer" };

const hash = (token: string) => createHash("sha256").update(token).digest("hex");
const normalize = (email: string) => email.trim().toLowerCase();

const byEmail = (email: string) => sql`lower(${subscriptionContracts.email}) = ${normalize(email)}`;

/**
 * Anmeldelink anfordern. Gibt es zur Adresse kein Abo und ist sie nicht für Kauf auf Rechnung
 * freigegeben (O2), passiert nichts – die Seite antwortet
 * trotzdem gleich (niemand soll erfahren, wer ein Abo hat). Der Link geht als Mail-Job raus.
 */
export async function requestPortalLink(
  tx: Tx,
  tenantId: string,
  email: string,
  now = new Date(),
  /** Rückweg nach der Anmeldung (S8, z. B. Artikel nur für Mitglieder); prüft die Storefront */
  next: string | null = null,
): Promise<boolean> {
  const [contract] = await tx
    .select({ id: subscriptionContracts.id })
    .from(subscriptionContracts)
    .where(byEmail(email))
    .limit(1);
  if (!contract && !(await invoiceCustomer(tx, email))) return false;
  const token = await createPortalToken(tx, tenantId, email, PORTAL_LINK_MINUTES, now);
  // Der Worker verschickt den Link und löscht ihn danach aus dem Job
  await tx.insert(jobs).values({
    tenantId,
    type: "mail",
    status: "queued",
    payload: {
      template: "subscription_portal_link",
      email: normalize(email),
      token,
      ...(next ? { next } : {}),
    },
  });
  return true;
}

/**
 * Anmeldelink anlegen (nur der Hash bleibt). Standard 30 Minuten; für die Mail zu einem von Hand
 * angelegten Abo („Zahlungsart hinterlegen“, S5) länger, weil der Kunde sie später öffnet.
 */
export async function createPortalToken(
  tx: Tx,
  tenantId: string,
  email: string,
  minutes: number,
  now = new Date(),
): Promise<string> {
  const token = randomBytes(32).toString("base64url");
  await tx.insert(subscriptionPortalTokens).values({
    tenantId,
    email: normalize(email),
    tokenHash: hash(token),
    expiresAt: new Date(now.getTime() + minutes * 60_000),
  });
  return token;
}

/** Link einlösen: einmal, innerhalb von 30 Minuten. Gibt das Geheimnis der neuen Sitzung zurück. */
export async function consumePortalLink(
  tx: Tx,
  tenantId: string,
  token: string,
  now = new Date(),
): Promise<string | null> {
  if (!/^[A-Za-z0-9_-]{20,100}$/.test(token)) return null;
  const [link] = await tx
    .update(subscriptionPortalTokens)
    .set({ usedAt: now })
    .where(
      and(
        eq(subscriptionPortalTokens.tokenHash, hash(token)),
        isNull(subscriptionPortalTokens.usedAt),
        gt(subscriptionPortalTokens.expiresAt, now),
      ),
    )
    .returning();
  if (!link) return null;
  return openPortalSession(tx, tenantId, link.email, now);
}

/** Neue Sitzung für die Adresse (Anmeldelink oder Passwort, C11). Gibt das Geheimnis zurück. */
export async function openPortalSession(
  tx: Tx,
  tenantId: string,
  email: string,
  now = new Date(),
  method: "link" | "password" = "link",
): Promise<string> {
  const session = randomBytes(32).toString("base64url");
  await tx.insert(subscriptionPortalSessions).values({
    tenantId,
    email: normalize(email),
    tokenHash: hash(session),
    method,
    expiresAt: new Date(now.getTime() + PORTAL_SESSION_HOURS * 60 * 60_000),
  });
  return session;
}

/** Alle Sitzungen der Adresse beenden – außer `keep` (nach einem neuen Passwort, C11) */
export async function endOtherPortalSessions(
  tx: Tx,
  email: string,
  keep: string | null,
): Promise<void> {
  await tx
    .delete(subscriptionPortalSessions)
    .where(
      and(
        eq(subscriptionPortalSessions.email, normalize(email)),
        keep ? sql`${subscriptionPortalSessions.tokenHash} <> ${hash(keep)}` : undefined,
      ),
    );
}

/** Sitzung (Cookie) mit Adresse, Art und Beginn oder null, wenn abgelaufen oder unbekannt */
export async function portalSessionInfo(
  tx: Tx,
  session: string | undefined,
  now = new Date(),
): Promise<{ email: string; method: string; createdAt: Date } | null> {
  if (!session || !/^[A-Za-z0-9_-]{20,100}$/.test(session)) return null;
  const [row] = await tx
    .select({
      email: subscriptionPortalSessions.email,
      method: subscriptionPortalSessions.method,
      createdAt: subscriptionPortalSessions.createdAt,
    })
    .from(subscriptionPortalSessions)
    .where(
      and(
        eq(subscriptionPortalSessions.tokenHash, hash(session)),
        gt(subscriptionPortalSessions.expiresAt, now),
      ),
    );
  return row ?? null;
}

/** Adresse zur Sitzung (Cookie) oder null, wenn abgelaufen oder unbekannt */
export async function portalEmail(
  tx: Tx,
  session: string | undefined,
  now = new Date(),
): Promise<string | null> {
  if (!session || !/^[A-Za-z0-9_-]{20,100}$/.test(session)) return null;
  const [row] = await tx
    .select({ email: subscriptionPortalSessions.email })
    .from(subscriptionPortalSessions)
    .where(
      and(
        eq(subscriptionPortalSessions.tokenHash, hash(session)),
        gt(subscriptionPortalSessions.expiresAt, now),
      ),
    );
  return row?.email ?? null;
}

export async function endPortalSession(tx: Tx, session: string): Promise<void> {
  await tx
    .delete(subscriptionPortalSessions)
    .where(eq(subscriptionPortalSessions.tokenHash, hash(session)));
}

export interface PortalDelivery {
  cycle: number;
  status: string;
  dueAt: Date;
  order: { number: number; status: string; total: number; statusToken: string } | null;
}

export interface PortalContract {
  contract: SubscriptionContract;
  lines: (typeof subscriptionLines.$inferSelect)[];
  /** Preis der nächsten Lieferung; null ohne nächsten Termin */
  next: Awaited<ReturnType<typeof renewalQuote>> | null;
  /** Bestellung zur nächsten Lieferung ist schon angelegt – Termin und Inhalt stehen fest */
  nextLocked: boolean;
  deliveries: PortalDelivery[];
  /** Testabo (Shop im Entwurf beim Abschluss) – Mollie im Testmodus */
  test: boolean;
}

/** Alle Abos der Adresse, neueste zuerst, mit Lieferungen und Preis der nächsten */
export async function listPortalContracts(tx: Tx, email: string): Promise<PortalContract[]> {
  const contracts = await tx
    .select()
    .from(subscriptionContracts)
    .where(byEmail(email))
    .orderBy(desc(subscriptionContracts.number));
  if (contracts.length === 0) return [];
  const ids = contracts.map((c) => c.id);
  const lines = await tx
    .select()
    .from(subscriptionLines)
    .where(inArray(subscriptionLines.contractId, ids))
    .orderBy(asc(subscriptionLines.position));
  const cycles = await tx
    .select({
      cycle: subscriptionCycles,
      order: {
        number: orders.number,
        status: orders.status,
        total: orders.total,
        statusToken: orders.statusToken,
        test: orders.test,
      },
    })
    .from(subscriptionCycles)
    .leftJoin(orders, eq(orders.id, subscriptionCycles.orderId))
    .where(inArray(subscriptionCycles.contractId, ids))
    .orderBy(desc(subscriptionCycles.cycle));
  const result: PortalContract[] = [];
  for (const contract of contracts) {
    const own = cycles.filter((c) => c.cycle.contractId === contract.id);
    const open = own.find((c) => c.cycle.status === "scheduled");
    result.push({
      contract,
      lines: lines.filter((l) => l.contractId === contract.id),
      next:
        contract.nextAt && ["active", "cancelled", "paused"].includes(contract.status)
          ? await renewalQuote(tx, contract)
          : null,
      nextLocked: Boolean(open?.cycle.orderId),
      deliveries: own.map((c) => ({
        cycle: c.cycle.cycle,
        status: c.cycle.status,
        dueAt: c.cycle.dueAt,
        order: c.order?.number
          ? {
              number: c.order.number,
              status: c.order.status,
              total: c.order.total,
              statusToken: c.order.statusToken,
            }
          : null,
      })),
      test: own.find((c) => c.cycle.cycle === 1)?.order?.test ?? false,
    });
  }
  return result;
}

interface Change {
  contract: SubscriptionContract;
  settings: SubscriptionSettings;
  /** Offene Lieferung (Zyklus „geplant“), falls es schon eine gibt */
  open: typeof subscriptionCycles.$inferSelect | null;
}

/**
 * Abo der Adresse sperren und prüfen, ob die Aktion erlaubt ist (Einstellungen → Abos). Fremde
 * Nummern sehen aus wie unbekannte – PortalError, keine Auskunft.
 */
async function forChange(
  tx: Tx,
  email: string,
  number: number,
  action: CustomerAction | null,
  actor: Actor = CUSTOMER,
): Promise<Change> {
  const [contract] = await tx
    .select()
    .from(subscriptionContracts)
    .where(and(byEmail(email), eq(subscriptionContracts.number, number)))
    .for("update");
  if (!contract) throw new PortalError("Abo nicht gefunden.");
  const settings = await getSubscriptionSettings(tx);
  if (
    actor.by === "customer" &&
    !actor.offer &&
    action &&
    !settings.customerActions.includes(action)
  ) {
    throw new PortalError("Das kann der Shop nur selbst ändern. Bitte schreib uns kurz.");
  }
  if (
    actor.by === "customer" &&
    action &&
    PREPAID_LOCKED_ACTIONS.has(action) &&
    prepaidLocked(contract)
  ) {
    throw new PortalError(
      "Deine Lieferungen sind schon bezahlt – Inhalt und Abo-Art lassen sich erst danach ändern.",
    );
  }
  const [open] = await tx
    .select()
    .from(subscriptionCycles)
    .where(
      and(
        eq(subscriptionCycles.contractId, contract.id),
        eq(subscriptionCycles.status, "scheduled"),
      ),
    );
  return { contract, settings, open: open ?? null };
}

const LOCKED = "Die nächste Lieferung ist schon bestellt. Diese Änderung geht erst danach wieder.";

/** Prepaid (S7): Diese Aktionen ändern, was bezahlt ist – gesperrt, solange ein Block läuft */
export const PREPAID_LOCKED_ACTIONS = new Set<CustomerAction>([
  "changeQuantity",
  "swap",
  "addOneTime",
  "changeInterval",
]);

/** Laufen bezahlte Prepaid-Lieferungen, oder ist ein neuer Block gekauft? */
export function prepaidLocked(
  contract: Pick<SubscriptionContract, "terms" | "prepaidThrough" | "prepaidRenew" | "deliveries">,
): boolean {
  return (
    Boolean(contract.terms.prepaid) &&
    contract.prepaidThrough !== null &&
    (contract.deliveries < contract.prepaidThrough || contract.prepaidRenew)
  );
}

/**
 * Prepaid (S7): weitere Lieferungen kaufen. Die erste Lieferung nach dem bezahlten Block bucht
 * den neuen Block ab (bzw. stellt ihn in Rechnung) – mit Erinnerung vorher. Eine aktive
 * Entscheidung des Kunden, keine stillschweigende Verlängerung.
 */
export async function buyPrepaidBlock(
  tx: Tx,
  tenantId: string,
  email: string,
  number: number,
  now = new Date(),
): Promise<void> {
  const change = await forChange(tx, email, number, null);
  const { contract, open } = change;
  const prepaid = contract.terms.prepaid;
  if (!prepaid || contract.prepaidThrough === null)
    throw new PortalError("Dieses Abo hat keine Vorauszahlung.");
  if (!["active", "paused"].includes(contract.status) || !contract.nextAt)
    throw new PortalError("Dieses Abo läuft nicht mehr. Bestell es bitte neu im Shop.");
  if (contract.prepaidRenew) throw new PortalError("Du hast die Lieferungen schon gekauft.");
  // Läuft schon je Lieferung und ist die nächste bestellt: der Block beginnt danach
  const startsNow = contract.deliveries >= contract.prepaidThrough;
  if (startsNow && open?.orderId) throw new PortalError(LOCKED);
  await tx
    .update(subscriptionContracts)
    .set({
      prepaidRenew: true,
      // Läuft schon je Lieferung: der Block beginnt mit der nächsten Lieferung
      ...(startsNow ? { prepaidThrough: contract.deliveries } : {}),
      updatedAt: now,
    })
    .where(eq(subscriptionContracts.id, contract.id));
  // Erinnerung für die nächste Lieferung neu – jetzt mit dem Betrag des Blocks
  if (startsNow) await replan(tx, change);
  const through = startsNow ? contract.deliveries : contract.prepaidThrough;
  const quote = await renewalQuote(
    tx,
    { ...contract, prepaidThrough: through, prepaidRenew: true },
    through + 1,
  );
  const amount = quote.total === null ? "" : ` über ${formatPrice(quote.total)}`;
  await record(
    tx,
    tenantId,
    contract,
    "prepaid_renewed",
    { deliveries: prepaid.deliveries, total: quote.total },
    `${prepaid.deliveries} weitere Lieferungen gekauft. ${
      contract.paymentMode === "charge" ? "Die Abbuchung" : "Die Rechnung"
    }${amount} kommt mit der ${startsNow ? "nächsten Lieferung" : "ersten Lieferung nach den schon bezahlten"}; ein paar Tage vorher erinnern wir dich.`,
    { notifyMerchant: true },
  );
}

/** Termin ändern: offene, noch nicht bestellte Lieferung verwerfen (der Planer plant neu) */
async function nextCycleNumber(tx: Tx, { contract, open }: Change): Promise<number> {
  if (open?.orderId) throw new PortalError(LOCKED);
  if (open) {
    await tx
      .delete(subscriptionCycles)
      .where(
        and(
          eq(subscriptionCycles.contractId, contract.id),
          eq(subscriptionCycles.cycle, open.cycle),
        ),
      );
  }
  const [last] = await tx
    .select({ n: max(subscriptionCycles.cycle) })
    .from(subscriptionCycles)
    .where(eq(subscriptionCycles.contractId, contract.id));
  return (last?.n ?? 0) + 1;
}

async function record(
  tx: Tx,
  tenantId: string,
  contract: SubscriptionContract,
  type: string,
  details: Record<string, unknown>,
  confirmation: string,
  { notifyMerchant = false, actor = CUSTOMER }: { notifyMerchant?: boolean; actor?: Actor } = {},
): Promise<void> {
  await recordSubscriptionEvent(tx, {
    tenantId,
    contractId: contract.id,
    type,
    actor: actor.by,
    userId: actor.by === "merchant" ? actor.userId : null,
    details: { ...details, via: actor.by === "merchant" ? "Admin" : "Kundenportal" },
  });
  await enqueueSubscriptionMail(tx, tenantId, {
    template: "subscription_changed",
    contractId: contract.id,
    change: confirmation,
    // Hat der Händler selbst geändert, braucht er keinen Hinweis
    notifyMerchant: notifyMerchant && actor.by === "customer",
    by: actor.by,
  });
}

const DAY_MS = 24 * 60 * 60 * 1000;
const dateText = (date: Date) =>
  date.toLocaleDateString("de-DE", { dateStyle: "long", timeZone: "Europe/Berlin" });

function requireRunning(contract: SubscriptionContract) {
  if (!["active", "cancelled"].includes(contract.status) || !contract.nextAt) {
    throw new PortalError("Dieses Abo hat keine weitere Lieferung.");
  }
}

/** Pausieren bis `until` (Einstellung: höchstens so viele Tage); dann geht es dort weiter */
export async function pauseSubscription(
  tx: Tx,
  tenantId: string,
  email: string,
  number: number,
  until: Date,
  now = new Date(),
  actor: Actor = CUSTOMER,
): Promise<void> {
  const change = await forChange(tx, email, number, "pause", actor);
  const { contract, settings } = change;
  if (contract.status !== "active" || !contract.nextAt) {
    throw new PortalError("Nur ein laufendes Abo lässt sich pausieren.");
  }
  if (until.getTime() < now.getTime() + DAY_MS) {
    throw new PortalError("Bitte ein Datum ab morgen wählen.");
  }
  // Eine Pause darf die nächste Lieferung nicht vorziehen (früher liefern und abbuchen als erwartet)
  if (until.getTime() <= contract.nextAt.getTime()) {
    throw new PortalError(
      `Die nächste Lieferung ist ohnehin erst am ${dateText(contract.nextAt)}. Zum Pausieren bitte ein späteres Datum wählen – einen früheren Termin legt „Termin verschieben“ fest.`,
    );
  }
  if (
    actor.by === "customer" &&
    !actor.offer &&
    until.getTime() > now.getTime() + settings.maxPauseDays * DAY_MS
  ) {
    throw new PortalError(`Pausieren geht höchstens ${settings.maxPauseDays} Tage.`);
  }
  // Feste Termine (S7): weiter geht es zum nächsten Termin ab dem Datum
  until = snapToSchedule(contract.terms, until);
  const cycle = await nextCycleNumber(tx, change);
  await tx
    .update(subscriptionContracts)
    .set({
      status: "paused",
      pausedUntil: until,
      nextAt: until,
      scheduleAnchor: until,
      anchorCycle: cycle,
      updatedAt: now,
    })
    .where(eq(subscriptionContracts.id, contract.id));
  await record(
    tx,
    tenantId,
    contract,
    "paused",
    { until: until.toISOString() },
    `Dein Abo ist pausiert. Die nächste Lieferung kommt am ${dateText(until)}, danach geht es im gewohnten Takt weiter.`,
    { notifyMerchant: true, actor },
  );
}

/** Nächste Lieferung überspringen; die übernächste kommt zu ihrem Termin */
export async function skipNextDelivery(
  tx: Tx,
  tenantId: string,
  email: string,
  number: number,
  now = new Date(),
  actor: Actor = CUSTOMER,
): Promise<Date> {
  const change = await forChange(tx, email, number, "skip", actor);
  const { contract } = change;
  requireRunning(contract);
  const cycle = await nextCycleNumber(tx, change);
  await tx.insert(subscriptionCycles).values({
    tenantId,
    contractId: contract.id,
    cycle,
    dueAt: contract.nextAt!,
    status: "skipped",
    lastError: actor.by === "merchant" ? "Vom Shop übersprungen" : "Vom Kunden übersprungen",
  });
  const next = cycleDate(contract, cycle + 1);
  await tx
    .update(subscriptionContracts)
    .set({ nextAt: next, updatedAt: now })
    .where(eq(subscriptionContracts.id, contract.id));
  await record(
    tx,
    tenantId,
    contract,
    "skipped",
    { cycle, skipped: contract.nextAt!.toISOString() },
    `Die Lieferung am ${dateText(contract.nextAt!)} fällt aus – es wird nichts berechnet. Die nächste kommt am ${dateText(next)}.`,
    { actor },
  );
  return next;
}

/** Nächsten Termin verschieben (frühestens morgen, höchstens so viele Tage später); Takt folgt */
export async function rescheduleNextDelivery(
  tx: Tx,
  tenantId: string,
  email: string,
  number: number,
  date: Date,
  now = new Date(),
  actor: Actor = CUSTOMER,
): Promise<void> {
  const change = await forChange(tx, email, number, "reschedule", actor);
  const { contract, settings } = change;
  requireRunning(contract);
  if (date.getTime() < now.getTime() + DAY_MS) {
    throw new PortalError("Bitte ein Datum ab morgen wählen.");
  }
  if (
    actor.by === "customer" &&
    date.getTime() > contract.nextAt!.getTime() + settings.maxRescheduleDays * DAY_MS
  ) {
    throw new PortalError(
      `Verschieben geht höchstens ${settings.maxRescheduleDays} Tage nach dem bisherigen Termin.`,
    );
  }
  date = snapToSchedule(contract.terms, date);
  const cycle = await nextCycleNumber(tx, change);
  await tx
    .update(subscriptionContracts)
    .set({ nextAt: date, scheduleAnchor: date, anchorCycle: cycle, updatedAt: now })
    .where(eq(subscriptionContracts.id, contract.id));
  await record(
    tx,
    tenantId,
    contract,
    "rescheduled",
    { from: contract.nextAt!.toISOString(), to: date.toISOString() },
    `Deine nächste Lieferung kommt am ${dateText(date)} statt am ${dateText(contract.nextAt!)}. Die folgenden Lieferungen richten sich danach.`,
    { actor },
  );
}

/** Lieferadresse für alle künftigen Bestellungen */
export async function changeShippingAddress(
  tx: Tx,
  tenantId: string,
  email: string,
  number: number,
  address: Address,
  now = new Date(),
  actor: Actor = CUSTOMER,
): Promise<{ fromNext: boolean }> {
  const { contract, open } = await forChange(tx, email, number, "changeAddress", actor);
  if (!["active", "cancelled", "paused"].includes(contract.status)) {
    throw new PortalError("Dieses Abo hat keine weitere Lieferung.");
  }
  await tx
    .update(subscriptionContracts)
    .set({ shippingAddress: address, updatedAt: now })
    .where(eq(subscriptionContracts.id, contract.id));
  // Schon bestellte Lieferung geht an die alte Adresse – der Händler kann sie im Admin ändern
  const fromNext = !open?.orderId;
  await record(
    tx,
    tenantId,
    contract,
    "address_changed",
    { fromNext },
    `Deine Lieferadresse ist jetzt: ${[address.name, address.street, `${address.postalCode} ${address.city}`].join(", ")}.${
      fromNext ? "" : " Die schon bestellte nächste Lieferung geht noch an die bisherige Adresse."
    }`,
    { notifyMerchant: !fromNext, actor },
  );
  return { fromNext };
}

/**
 * Kündigen im Portal: derselbe Weg wie der Kündigungsbutton (§ 312k BGB), ordentlich zum
 * nächstmöglichen Termin, mit Eingangsbestätigung. Immer erlaubt – ein Angebot vorher ist nur
 * ein Vorschlag (S6). Grund aus der Liste des Händlers, bei „Anderer Grund“ der Freitext.
 */
export async function cancelFromPortal(
  tx: Tx,
  tenantId: string,
  email: string,
  number: number,
  reasonId: string | null,
  note: string,
  now = new Date(),
): Promise<CancellationResult> {
  const { contract, open } = await forChange(tx, email, number, null);
  const choices = await cancelChoices(tx, contract, Boolean(open?.orderId), now);
  const choice = choices.find((c) => c.id === reasonId) ?? null;
  const text = note.trim();
  const reason =
    choice && choice.id !== OTHER_REASON.id
      ? `${choice.label}${text ? `: ${text}` : ""}`
      : text || (choice?.label ?? "");
  return createSubscriptionCancellation(
    tx,
    tenantId,
    {
      name: contract.billingAddress.name,
      email: contract.email,
      contract: String(contract.number),
      kind: "ordinary",
      reason,
      effectiveDate: null,
    },
    now,
    "Kundenportal",
    choice ? { reason: choice.id, offerDeclined: choice.offer !== null } : {},
  );
}

/* ---- Kündigungsgrund und Rückhalteangebot (S6) ---- */

/** Höchstens ein angenommenes Angebot je Abo in diesem Zeitraum – sonst ließe es sich abholen */
export const OFFER_EVERY_DAYS = 365;

export interface CancelChoice {
  id: string;
  label: string;
  /** Angebot, wie der Kunde es sieht; null = direkt zur Kündigung */
  offer: {
    type: RetentionOfferType;
    title: string;
    text: string;
    /** Nur bei „Längeres Intervall“: wählbare Pläne */
    plans: PortalOptions["plans"];
  } | null;
}

/**
 * Gründe für die Kündigung im Portal, jeweils mit dem Angebot, das gerade passt: Pausieren nur
 * für laufende Abos, nichts, was die schon bestellte Lieferung ändern würde, „Längeres Intervall“
 * nur, wenn es einen solchen Plan für alle Artikel gibt.
 */
export async function cancelChoices(
  tx: Tx,
  contract: SubscriptionContract,
  locked: boolean,
  now = new Date(),
): Promise<CancelChoice[]> {
  const reasons = [...(await getCancelReasons(tx)), OTHER_REASON];
  const [recent] = await tx
    .select({ id: subscriptionEvents.id })
    .from(subscriptionEvents)
    .where(
      and(
        eq(subscriptionEvents.contractId, contract.id),
        eq(subscriptionEvents.type, "retention_accepted"),
        gt(subscriptionEvents.createdAt, new Date(now.getTime() - OFFER_EVERY_DAYS * DAY_MS)),
      ),
    )
    .limit(1);
  // Prepaid (S7): bezahlte Lieferungen kommen ohnehin – Rabatt oder anderes Intervall passen nicht
  const running =
    ["active", "cancelled"].includes(contract.status) &&
    contract.nextAt !== null &&
    !locked &&
    !contract.terms.prepaid;
  let longer: PortalOptions["plans"] | null = null;

  const present = async (offer: RetentionOffer): Promise<CancelChoice["offer"]> => {
    switch (offer.type) {
      case "interval": {
        if (!running || contract.status !== "active") return null;
        const current = intervalDays(contract.terms.intervalUnit, contract.terms.intervalCount);
        longer ??= (await portalOptions(tx, contract)).plans.filter(
          (p) => intervalDays(p.intervalUnit, p.intervalCount) > current,
        );
        if (longer.length === 0) return null;
        return {
          type: "interval",
          title: "Seltener liefern lassen?",
          text: "Statt zu kündigen, kannst du dein Abo in einem längeren Intervall weiterlaufen lassen. Die nächste Lieferung bleibt an ihrem Termin.",
          plans: longer,
        };
      }
      case "discount":
        if (!["active", "paused"].includes(contract.status)) return null;
        return {
          type: "discount",
          title: `${offer.percent} % Rabatt für dich`,
          text: `Bleib dabei und spare ${offer.percent} % auf ${
            offer.deliveries === 1
              ? "deine nächste Lieferung"
              : `deine nächsten ${offer.deliveries} Lieferungen`
          } – zusätzlich zu deinem Abo-Rabatt.${locked ? " Die schon bestellte nächste Lieferung zählt nicht mit." : ""}`,
          plans: [],
        };
      case "pause":
        if (!running || contract.status !== "active") return null;
        return {
          type: "pause",
          title: `${describeDays(offer.days)} Pause statt Kündigung?`,
          text: `Bis zum ${dateText(pauseUntil(contract, offer.days, now))} wird nichts geliefert und nichts berechnet. Danach geht es im gewohnten Takt weiter.`,
          plans: [],
        };
      case "skip":
        if (!running) return null;
        return {
          type: "skip",
          title: "Nur die nächste Lieferung auslassen?",
          text: `Die Lieferung am ${dateText(contract.nextAt!)} fällt aus und wird nicht berechnet. Danach geht es im gewohnten Takt weiter.`,
          plans: [],
        };
    }
  };

  const result: CancelChoice[] = [];
  for (const r of reasons) {
    result.push({
      id: r.id,
      label: r.label,
      offer: r.offer && !recent ? await present(r.offer) : null,
    });
  }
  return result;
}

/** Pause aus einem Angebot: so viele Tage ab heute, zur Uhrzeit des bisherigen Termins */
function pauseUntil(contract: SubscriptionContract, days: number, now: Date): Date {
  const day = berlinDay(new Date(now.getTime() + days * DAY_MS));
  return atBerlinDay(day, contract.nextAt ?? now) ?? new Date(now.getTime() + days * DAY_MS);
}

const OFFER: Actor = { by: "customer", offer: true };

/**
 * Angebot annehmen statt zu kündigen. Das Abo läuft weiter; im Verlauf steht der Grund und das
 * Angebot (für die Auswertung in S9). Gibt die Bestätigung für die Seite zurück.
 */
export async function acceptRetentionOffer(
  tx: Tx,
  tenantId: string,
  email: string,
  number: number,
  reasonId: string,
  planId: string | null,
  now = new Date(),
): Promise<string> {
  const change = await forChange(tx, email, number, null);
  const { contract, open } = change;
  const locked = Boolean(open?.orderId);
  const choice = (await cancelChoices(tx, contract, locked, now)).find((c) => c.id === reasonId);
  const reason = (await getCancelReasons(tx)).find((r) => r.id === reasonId);
  if (!choice?.offer || !reason?.offer) {
    throw new PortalError("Dieses Angebot gibt es nicht mehr. Du kannst trotzdem kündigen.");
  }
  const offer = reason.offer;
  const details = { reason: reason.id, reasonLabel: reason.label, offer };
  const accepted = () =>
    recordSubscriptionEvent(tx, {
      tenantId,
      contractId: contract.id,
      type: "retention_accepted",
      actor: "customer",
      details: { ...details, via: "Kundenportal" },
    });

  switch (offer.type) {
    case "interval": {
      const plan = choice.offer.plans.find((p) => p.id === planId);
      if (!plan) throw new PortalError("Bitte ein Intervall wählen.");
      await accepted();
      await changeInterval(tx, tenantId, email, number, plan.id, now, OFFER);
      return `Schön, dass du bleibst! Dein Abo läuft jetzt ${describeInterval(plan.intervalUnit, plan.intervalCount)}.`;
    }
    case "pause": {
      const until = pauseUntil(contract, offer.days, now);
      await accepted();
      await pauseSubscription(tx, tenantId, email, number, until, now, OFFER);
      return `Schön, dass du bleibst! Dein Abo ist pausiert bis ${dateText(until)}.`;
    }
    case "skip": {
      await accepted();
      const next = await skipNextDelivery(tx, tenantId, email, number, now, OFFER);
      return `Schön, dass du bleibst! Die nächste Lieferung fällt aus, weiter geht es am ${dateText(next)}.`;
    }
    case "discount": {
      const fromDelivery = contract.deliveries + (locked ? 2 : 1);
      const discount: RetentionDiscount = {
        percent: offer.percent,
        fromDelivery,
        toDelivery: fromDelivery + offer.deliveries - 1,
      };
      await tx
        .update(subscriptionContracts)
        .set({ retentionDiscount: discount, updatedAt: now })
        .where(eq(subscriptionContracts.id, contract.id));
      // Erinnerung zur nächsten Lieferung neu, mit dem neuen Betrag
      await replan(tx, change);
      const span =
        offer.deliveries === 1
          ? `die ${fromDelivery}. Lieferung`
          : `die Lieferungen ${fromDelivery} bis ${discount.toDelivery}`;
      await record(
        tx,
        tenantId,
        contract,
        "retention_accepted",
        { ...details, discount },
        `Schön, dass du bleibst! Du bekommst ${offer.percent} % Rabatt zusätzlich auf ${span} deines Abos.`,
      );
      return `Schön, dass du bleibst! Du sparst ${offer.percent} % zusätzlich auf ${span}.`;
    }
  }
}

/* ---- Schritt 2: Inhalt ändern, Einmal-Artikel, Zahlungsart ---- */

/** Inhalt geändert: noch nicht bestellte Lieferung neu planen (neue Erinnerung mit neuem Betrag) */
async function replan(tx: Tx, { contract, open }: Change): Promise<boolean> {
  if (open && !open.orderId) {
    await tx
      .delete(subscriptionCycles)
      .where(
        and(
          eq(subscriptionCycles.contractId, contract.id),
          eq(subscriptionCycles.cycle, open.cycle),
        ),
      );
  }
  // false = die nächste Lieferung ist schon bestellt, die Änderung gilt ab der übernächsten
  return !open?.orderId;
}

/** Box zum Selbstzusammenstellen im Abo (S7): Auswahl und was sich wählen lässt */
export interface PortalBox {
  lineId: string;
  count: number;
  selection: BoxItem[];
  options: BoxOption[];
}

export async function portalBoxes(tx: Tx, contract: SubscriptionContract): Promise<PortalBox[]> {
  const lines = await tx
    .select()
    .from(subscriptionLines)
    .where(eq(subscriptionLines.contractId, contract.id))
    .orderBy(asc(subscriptionLines.position));
  const result: PortalBox[] = [];
  for (const line of lines) {
    if (!line.variantId) continue;
    const box = await boxOfVariant(tx, line.variantId);
    if (box?.kind !== "pick") continue;
    result.push({
      lineId: line.id,
      count: box.count,
      selection: line.selection ?? [],
      options: await boxOptions(tx, box.categoryId),
    });
  }
  return result;
}

/**
 * Box neu zusammenstellen (S7). Gilt ab der nächsten noch nicht bestellten Lieferung – der
 * Stichtag ist, wann der Planer die Bestellung anlegt. Immer erlaubt: die Box lebt davon.
 */
export async function changeBoxSelection(
  tx: Tx,
  tenantId: string,
  email: string,
  number: number,
  lineId: string,
  picks: { variantId: string; quantity: number }[],
  now = new Date(),
  actor: Actor = CUSTOMER,
): Promise<{ fromNext: boolean }> {
  const change = await forChange(tx, email, number, null, actor);
  requireOpen(change.contract);
  const [line] = await tx
    .select()
    .from(subscriptionLines)
    .where(
      and(eq(subscriptionLines.id, lineId), eq(subscriptionLines.contractId, change.contract.id)),
    );
  if (!line?.variantId) throw new PortalError("Position nicht gefunden.");
  const box = await boxOfVariant(tx, line.variantId);
  if (box?.kind !== "pick") throw new PortalError("Diese Box stellt der Shop zusammen.");
  let selection: BoxItem[];
  try {
    selection = await resolveSelection(tx, box, picks);
  } catch (error) {
    if (error instanceof BoxError) throw new PortalError(error.message);
    throw error;
  }
  await tx
    .update(subscriptionLines)
    .set({ selection, label: boxLabel(selection) })
    .where(eq(subscriptionLines.id, line.id));
  const fromNext = await replan(tx, change);
  await tx
    .update(subscriptionContracts)
    .set({ updatedAt: now })
    .where(eq(subscriptionContracts.id, change.contract.id));
  await record(
    tx,
    tenantId,
    change.contract,
    "box_changed",
    { lineId, selection: boxLabel(selection) },
    `Box neu zusammengestellt: ${boxLabel(selection)}.${later(fromNext)}`,
    { actor },
  );
  return { fromNext };
}

function requireOpen(contract: SubscriptionContract) {
  if (!["active", "cancelled", "paused"].includes(contract.status)) {
    throw new PortalError("Dieses Abo hat keine weitere Lieferung.");
  }
}

const later = (fromNext: boolean) =>
  fromNext ? "" : " Die schon bestellte nächste Lieferung bleibt wie sie ist.";

export interface PortalOption {
  variantId: string;
  label: string;
  price: number;
  stock: number;
}

export interface PortalOptions {
  /** Andere Pläne, die für alle Artikel des Abos gelten, mit Betrag der nächsten Lieferung */
  plans: {
    id: string;
    name: string;
    intervalUnit: IntervalUnit;
    intervalCount: number;
    total: number | null;
  }[];
  /** Zum Tauschen: Artikel desselben Plans (ohne Plan: Varianten derselben Artikel) */
  swap: PortalOption[];
  /** Als Einmal-Artikel wählbar: alle aktiven Artikel */
  oneTime: PortalOption[];
  /** Vorgemerkte Einmal-Artikel */
  pending: { id: string; label: string; quantity: number; price: number }[];
}

async function optionRows(tx: Tx, where: SQL): Promise<PortalOption[]> {
  const rows = await tx
    .select({
      variant: variants,
      title: products.title,
      options: products.options,
      delivery: products.delivery,
    })
    .from(variants)
    .innerJoin(products, eq(products.id, variants.productId))
    .where(and(eq(products.active, true), where))
    .orderBy(asc(products.title), asc(variants.position))
    .limit(300);
  const stock = await stockForVariants(
    tx,
    rows.map((r) => r.variant.id),
  );
  return rows.map(({ variant, title, options, delivery }) => {
    const label = variantLabel(variant.optionValues, options);
    return {
      variantId: variant.id,
      label: label ? `${title} – ${label}` : title,
      price: variant.priceGross,
      stock: delivery === "none" ? UNLIMITED_STOCK : (stock.get(variant.id) ?? 0),
    };
  });
}

/** Was der Kunde in Schritt 2 wählen kann – für die Detailseite im Portal */
export async function portalOptions(
  tx: Tx,
  contract: SubscriptionContract,
): Promise<PortalOptions> {
  const lines = await tx
    .select()
    .from(subscriptionLines)
    .where(eq(subscriptionLines.contractId, contract.id));
  const variantIds = lines.flatMap((l) => (l.variantId ? [l.variantId] : []));

  // Pläne, die für jede Variante des Abos gelten
  let planIds = null as Set<string> | null;
  const byId = new Map<string, Awaited<ReturnType<typeof plansForVariant>>[number]>();
  for (const id of variantIds) {
    const plans = await plansForVariant(tx, id);
    for (const p of plans) byId.set(p.id, p);
    const ids = new Set(plans.map((p) => p.id));
    planIds = planIds === null ? ids : new Set([...planIds].filter((p) => ids.has(p)));
  }
  const plans: PortalOptions["plans"] = [];
  for (const id of planIds ?? []) {
    if (id === contract.sellingPlanId) continue;
    const plan = byId.get(id)!;
    const quote = await renewalQuote(tx, { ...contract, terms: planTerms(plan) });
    plans.push({
      id,
      name: plan.name,
      intervalUnit: plan.intervalUnit,
      intervalCount: plan.intervalCount,
      total: quote.total,
    });
  }

  const swap = contract.sellingPlanId
    ? await optionRows(
        tx,
        sql`exists (select 1 from ${sellingPlanAssignments} a
          where a.selling_plan_id = ${contract.sellingPlanId}
            and (a.variant_id = ${variants.id} or a.product_id = ${products.id}
              or a.category_id = ${products.categoryId}))`,
      )
    : variantIds.length > 0
      ? await optionRows(
          tx,
          sql`${variants.productId} in (select v.product_id from ${variants} v where v.id in (${sql.join(
            variantIds.map((v) => sql`${v}`),
            sql`, `,
          )}))`,
        )
      : [];
  // Artikel „nur für Mitglieder“ (S8) nur, wenn die Adresse des Abos gerade Mitglied ist
  const oneTime = await optionRows(
    tx,
    (await membershipOf(tx, contract.email)) ? sql`true` : sql`not ${membersOnlyProduct}`,
  );
  const quote = await renewalQuote(tx, contract);
  const pending = [...quote.extras];
  const waiting = await tx
    .select({ id: subscriptionOneTimeItems.id })
    .from(subscriptionOneTimeItems)
    .where(
      and(
        eq(subscriptionOneTimeItems.contractId, contract.id),
        isNull(subscriptionOneTimeItems.orderId),
      ),
    );
  // Auch wartende (ohne Bestand) zeigen, mit Preis aus der Auswahl
  const shown = new Set(pending.map((p) => p.oneTimeId));
  const extraRows = waiting.filter((w) => !shown.has(w.id));
  const all = new Map(oneTime.map((o) => [o.variantId, o]));
  const rest =
    extraRows.length > 0
      ? await tx
          .select()
          .from(subscriptionOneTimeItems)
          .where(
            inArray(
              subscriptionOneTimeItems.id,
              extraRows.map((r) => r.id),
            ),
          )
      : [];
  return {
    plans,
    swap,
    oneTime,
    pending: [
      ...pending.map((p) => ({
        id: p.oneTimeId!,
        label: p.label ? `${p.title} – ${p.label}` : p.title,
        quantity: p.quantity,
        price: p.unitPrice,
      })),
      ...rest.map((r) => ({
        id: r.id,
        label: `${all.get(r.variantId)?.label ?? "Artikel"} (wartet auf Bestand)`,
        quantity: r.quantity,
        price: all.get(r.variantId)?.price ?? 0,
      })),
    ],
  };
}

/** Intervall wechseln: anderer Plan, der für alle Artikel gilt; Takt ab dem nächsten Termin */
export async function changeInterval(
  tx: Tx,
  tenantId: string,
  email: string,
  number: number,
  planId: string,
  now = new Date(),
  actor: Actor = CUSTOMER,
): Promise<void> {
  const change = await forChange(tx, email, number, "changeInterval", actor);
  const { contract } = change;
  requireRunning(contract);
  const options = await portalOptions(tx, contract);
  if (!options.plans.some((p) => p.id === planId)) {
    throw new PortalError("Dieses Intervall gibt es für dein Abo nicht.");
  }
  const [plan] = await tx.select().from(sellingPlans).where(eq(sellingPlans.id, planId));
  const cycle = await nextCycleNumber(tx, change);
  const terms = planTerms(plan!);
  const next = snapToSchedule(terms, contract.nextAt!);
  await tx
    .update(subscriptionContracts)
    .set({
      sellingPlanId: plan!.id,
      terms,
      nextAt: next,
      scheduleAnchor: next,
      anchorCycle: cycle,
      updatedAt: now,
    })
    .where(eq(subscriptionContracts.id, contract.id));
  await record(
    tx,
    tenantId,
    contract,
    "interval_changed",
    { from: contract.terms.name, to: terms.name },
    `Dein Abo läuft jetzt im Plan „${terms.name}“ (${describeInterval(terms.intervalUnit, terms.intervalCount)}, Rabatt ${describeDiscount(terms.discount)}). Die nächste Lieferung bleibt am ${dateText(contract.nextAt!)}, danach geht es im neuen Takt weiter.`,
    { actor },
  );
}

/** Menge einer Position */
export async function changeQuantity(
  tx: Tx,
  tenantId: string,
  email: string,
  number: number,
  lineId: string,
  quantity: number,
  now = new Date(),
  actor: Actor = CUSTOMER,
): Promise<{ fromNext: boolean }> {
  const change = await forChange(tx, email, number, "changeQuantity", actor);
  requireOpen(change.contract);
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > 99) {
    throw new PortalError("Bitte eine Menge zwischen 1 und 99 wählen.");
  }
  const [line] = await tx
    .update(subscriptionLines)
    .set({ quantity })
    .where(
      and(eq(subscriptionLines.id, lineId), eq(subscriptionLines.contractId, change.contract.id)),
    )
    .returning();
  if (!line) throw new PortalError("Position nicht gefunden.");
  const fromNext = await replan(tx, change);
  await tx
    .update(subscriptionContracts)
    .set({ updatedAt: now })
    .where(eq(subscriptionContracts.id, change.contract.id));
  await record(
    tx,
    tenantId,
    change.contract,
    "quantity_changed",
    { lineId, quantity, fromNext },
    `Du bekommst jetzt ${quantity} × ${line.title}${line.label ? ` (${line.label})` : ""} je Lieferung.${later(fromNext)}`,
    { actor },
  );
  return { fromNext };
}

/** Position tauschen: andere Variante oder anderer Artikel desselben Plans, zum aktuellen Preis */
export async function swapLine(
  tx: Tx,
  tenantId: string,
  email: string,
  number: number,
  lineId: string,
  variantId: string,
  now = new Date(),
  actor: Actor = CUSTOMER,
): Promise<{ fromNext: boolean }> {
  const change = await forChange(tx, email, number, "swap", actor);
  requireOpen(change.contract);
  const options = await portalOptions(tx, change.contract);
  const target = options.swap.find((o) => o.variantId === variantId);
  if (!target) throw new PortalError("Diesen Artikel gibt es nicht im Abo.");
  const [row] = await tx
    .select({ variant: variants, title: products.title, options: products.options })
    .from(variants)
    .innerJoin(products, eq(products.id, variants.productId))
    .where(eq(variants.id, variantId));
  const [line] = await tx
    .update(subscriptionLines)
    .set({
      variantId,
      sku: row!.variant.sku,
      title: row!.title,
      label: variantLabel(row!.variant.optionValues, row!.options),
      // Neuer Artikel: sein heutiger Preis gilt als Grundpreis (Punkt 46)
      basePrice: row!.variant.priceGross,
    })
    .where(
      and(eq(subscriptionLines.id, lineId), eq(subscriptionLines.contractId, change.contract.id)),
    )
    .returning();
  if (!line) throw new PortalError("Position nicht gefunden.");
  const fromNext = await replan(tx, change);
  await tx
    .update(subscriptionContracts)
    .set({ updatedAt: now })
    .where(eq(subscriptionContracts.id, change.contract.id));
  await record(
    tx,
    tenantId,
    change.contract,
    "swapped",
    { lineId, variantId, fromNext },
    `Statt des bisherigen Artikels bekommst du jetzt ${target.label} – Grundpreis ${formatPrice(target.price)}, dazu dein Abo-Rabatt.${later(fromNext)}`,
    { actor },
  );
  return { fromNext };
}

const MAX_ONE_TIME = 10;

/** Einmal-Artikel zur nächsten Lieferung vormerken (ohne Abo-Rabatt) */
export async function addOneTimeItem(
  tx: Tx,
  tenantId: string,
  email: string,
  number: number,
  variantId: string,
  quantity: number,
  now = new Date(),
  actor: Actor = CUSTOMER,
): Promise<{ fromNext: boolean }> {
  const change = await forChange(tx, email, number, "addOneTime", actor);
  requireRunning(change.contract);
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > 20) {
    throw new PortalError("Bitte eine Menge zwischen 1 und 20 wählen.");
  }
  const [product] = await tx
    .select({ title: products.title, membersOnly: membersOnlyProduct })
    .from(variants)
    .innerJoin(products, eq(products.id, variants.productId))
    .where(and(eq(variants.id, variantId), eq(products.active, true)));
  if (!product) throw new PortalError("Diesen Artikel gibt es nicht.");
  if (product.membersOnly && !(await membershipOf(tx, change.contract.email)))
    throw new PortalError("Diesen Artikel gibt es nur für Mitglieder.");
  const [count] = await tx
    .select({ n: sql<number>`count(*)::int` })
    .from(subscriptionOneTimeItems)
    .where(
      and(
        eq(subscriptionOneTimeItems.contractId, change.contract.id),
        isNull(subscriptionOneTimeItems.orderId),
      ),
    );
  if ((count?.n ?? 0) >= MAX_ONE_TIME) {
    throw new PortalError(`Höchstens ${MAX_ONE_TIME} Einmal-Artikel je Lieferung.`);
  }
  const fromNext = await replan(tx, change);
  await tx.insert(subscriptionOneTimeItems).values({
    tenantId,
    contractId: change.contract.id,
    variantId,
    quantity,
    createdAt: now,
  });
  await record(
    tx,
    tenantId,
    change.contract,
    "one_time_added",
    { variantId, quantity },
    `${quantity} × ${product.title} kommt einmalig mit ${fromNext ? "der nächsten" : "der übernächsten"} Lieferung und wird mit ihr berechnet.`,
    { actor },
  );
  return { fromNext };
}

/** Vorgemerkten Einmal-Artikel wieder entfernen (solange er nicht bestellt ist) */
export async function removeOneTimeItem(
  tx: Tx,
  tenantId: string,
  email: string,
  number: number,
  itemId: string,
  now = new Date(),
  actor: Actor = CUSTOMER,
): Promise<void> {
  const change = await forChange(tx, email, number, "addOneTime", actor);
  const [item] = await tx
    .delete(subscriptionOneTimeItems)
    .where(
      and(
        eq(subscriptionOneTimeItems.id, itemId),
        eq(subscriptionOneTimeItems.contractId, change.contract.id),
        isNull(subscriptionOneTimeItems.orderId),
      ),
    )
    .returning();
  if (!item) throw new PortalError("Dieser Artikel ist schon bestellt oder nicht mehr vorgemerkt.");
  await replan(tx, change);
  await tx
    .update(subscriptionContracts)
    .set({ updatedAt: now })
    .where(eq(subscriptionContracts.id, change.contract.id));
  await recordSubscriptionEvent(tx, {
    tenantId,
    contractId: change.contract.id,
    type: "one_time_removed",
    actor: actor.by,
    userId: actor.by === "merchant" ? actor.userId : null,
    details: { variantId: item.variantId, via: actor.by === "merchant" ? "Admin" : "Kundenportal" },
  });
}

/** Kleinstbetrag für ein neues Mandat (Mollie-Mindestbetrag), wird sofort erstattet */
export const MANDATE_AMOUNT = 1;
/** Erstattung des Kleinstbetrags – erledigt der Worker der Admin-App */
export const MANDATE_REFUND_JOB = "subscription_mandate_refund";

/**
 * Zahlungsart ändern ohne offene Lieferung: Abo prüfen; die Storefront legt danach die
 * Mollie-Zahlung an und merkt sie mit `setMandatePayment`. Gibt Testmodus und Mollie-Kunden zurück.
 */
export async function startMandateUpdate(
  tx: Tx,
  email: string,
  number: number,
): Promise<{ contract: SubscriptionContract; test: boolean }> {
  const { contract } = await forChange(tx, email, number, null);
  requireOpen(contract);
  return { contract, test: await contractIsTest(tx, contract.id) };
}

/** Testabo? (Erste Bestellung war ein Test – Shop im Entwurf beim Abschluss) */
export async function contractIsTest(tx: Tx, contractId: string): Promise<boolean> {
  const [first] = await tx
    .select({ test: orders.test })
    .from(subscriptionCycles)
    .innerJoin(orders, eq(orders.id, subscriptionCycles.orderId))
    .where(and(eq(subscriptionCycles.contractId, contractId), eq(subscriptionCycles.cycle, 1)));
  return first?.test ?? false;
}

export async function setMandatePayment(
  tx: Tx,
  contractId: string,
  ref: string,
  customerId: string,
): Promise<void> {
  await tx
    .update(subscriptionContracts)
    .set({ mandatePaymentRef: ref, mollieCustomerId: customerId })
    .where(eq(subscriptionContracts.id, contractId));
}

/** Abo zur offenen Mandats-Zahlung (Webhook, Rückkehr von Mollie) */
export async function contractByMandatePayment(
  tx: Tx,
  ref: string,
): Promise<SubscriptionContract | null> {
  const [contract] = await tx
    .select()
    .from(subscriptionContracts)
    .where(eq(subscriptionContracts.mandatePaymentRef, ref));
  return contract ?? null;
}

/**
 * Ergebnis der Mandats-Zahlung übernehmen: bezahlt → neues Mandat fürs Abo (Abbuchung ab jetzt),
 * Erstattung des Kleinstbetrags als Job; abgebrochen → nichts ändert sich. Zweimal aufgerufen
 * (Webhook und Rückkehr) passiert nur einmal etwas.
 */
export async function completeMandateUpdate(
  tx: Tx,
  tenantId: string,
  ref: string,
  payment: { status: string; customerId: string | null; mandateId: string | null; test: boolean },
  now = new Date(),
): Promise<"updated" | "failed" | null> {
  const [contract] = await tx
    .select()
    .from(subscriptionContracts)
    .where(eq(subscriptionContracts.mandatePaymentRef, ref))
    .for("update");
  if (!contract) return null;
  if (payment.status === "paid" && payment.mandateId && payment.customerId) {
    await tx
      .update(subscriptionContracts)
      .set({
        mollieCustomerId: payment.customerId,
        mollieMandateId: payment.mandateId,
        paymentMode: "charge",
        mandatePaymentRef: null,
        updatedAt: now,
      })
      .where(eq(subscriptionContracts.id, contract.id));
    await tx.insert(jobs).values({
      tenantId,
      type: MANDATE_REFUND_JOB,
      status: "queued",
      payload: { paymentRef: ref, contractNumber: contract.number, test: payment.test },
    });
    await record(
      tx,
      tenantId,
      contract,
      "payment_method_updated",
      { via: "Kundenportal" },
      "Deine neue Zahlungsart ist hinterlegt – künftige Lieferungen buchen wir darüber ab. Den Kleinstbetrag von 0,01 € haben wir dir zurückerstattet.",
    );
    return "updated";
  }
  if (["failed", "canceled", "expired"].includes(payment.status)) {
    await tx
      .update(subscriptionContracts)
      .set({ mandatePaymentRef: null, updatedAt: now })
      .where(eq(subscriptionContracts.id, contract.id));
    return "failed";
  }
  return null;
}
