import { NextResponse } from "next/server";
import { listPortalContracts, withTenant } from "@wawisys/db";
import { db } from "@/lib/db";
import { getFront, shopOrigin } from "@/lib/front";
import { syncMandatePayment } from "@/lib/mollie-sync";
import { portalSession } from "@/lib/portal";

/*
 * Rückkehr von Mollie nach „Zahlungsart ändern“ (Sprint S4): Status abfragen – lokal gibt es keinen
 * Webhook, live ist er manchmal langsamer als der Kunde – und zurück zum Abo mit Hinweis.
 */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ key: string; nummer: string }> },
) {
  const { key, nummer } = await params;
  const front = await getFront(key);
  const origin = await shopOrigin();
  if (!front) return NextResponse.redirect(`${origin}/`);
  const session = await portalSession(front);
  if (!session) return NextResponse.redirect(`${origin}/abo`);
  const found = (
    await withTenant(db, front.shop.tenantId, (tx) => listPortalContracts(tx, session.email))
  ).find((c) => String(c.contract.number) === nummer);
  if (!found) return NextResponse.redirect(`${origin}/abo`);
  const ref = found.contract.mandatePaymentRef;
  let outcome: "updated" | "failed" | null = null;
  if (ref) {
    try {
      outcome = await syncMandatePayment(front.shop.tenantId, ref, found.test);
    } catch (error) {
      console.error("[abo] Rückkehr Zahlungsart:", error instanceof Error ? error.message : error);
    }
  }
  const hint = outcome === "failed" ? "abgebrochen" : ref && !outcome ? "offen" : "ok";
  return NextResponse.redirect(`${origin}/abo/${nummer}?zahlungsart=${hint}`);
}
