import {
  contractByMandatePayment,
  contractIsTest,
  getOrderByPaymentRef,
  withTenant,
} from "@wawisys/db";
import { getFront } from "@/lib/front";
import { db } from "@/lib/db";
import { syncMandatePayment, syncMolliePayment } from "@/lib/mollie-sync";

/*
 * Webhook von Mollie: POST mit id=tr_… bei jeder Statusänderung. Der Inhalt ist nicht signiert,
 * deshalb fragen wir den Status selbst ab. Unbekannte IDs bekommen trotzdem 200 – sonst
 * wiederholt Mollie die Meldung, und Fremde lernen nichts über unsere Bestellungen.
 */

export async function POST(request: Request, { params }: { params: Promise<{ key: string }> }) {
  const front = await getFront((await params).key);
  const id = String((await request.formData().catch(() => null))?.get("id") ?? "");
  if (!front || !/^tr_[A-Za-z0-9]+$/.test(id)) return new Response(null, { status: 200 });
  const { order, contract } = await withTenant(db, front.shop.tenantId, async (tx) => {
    const order = await getOrderByPaymentRef(tx, id);
    // Keine Bestellung: vielleicht die Mandats-Zahlung aus dem Kundenportal (S4)
    const contract = order ? null : await contractByMandatePayment(tx, id);
    return { order, contract: contract && { test: await contractIsTest(tx, contract.id) } };
  });
  if (contract) {
    try {
      await syncMandatePayment(front.shop.tenantId, id, contract.test);
    } catch (error) {
      console.error("[mollie] Webhook Mandat:", error instanceof Error ? error.message : error);
      return new Response(null, { status: 500 });
    }
  }
  if (order) {
    try {
      await syncMolliePayment(front.shop.tenantId, order);
    } catch (error) {
      // 500 → Mollie versucht es später noch einmal
      console.error("[mollie] Webhook:", error instanceof Error ? error.message : error);
      return new Response(null, { status: 500 });
    }
  }
  return new Response(null, { status: 200 });
}
