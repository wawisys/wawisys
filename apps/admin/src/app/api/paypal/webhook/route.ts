import { syncByPaypalId } from "@/lib/billing";
import { paypalWebhookConfigured, resolveSubscriptionId, verifyPaypalWebhook } from "@/lib/paypal";

/**
 * POST /api/paypal/webhook – PayPal meldet eine Änderung an einem Abo. Ein Anstoß, keine
 * Auskunft: Nach der Signaturprüfung zählt nur die Abo-Kennung, den Stand holt syncByPaypalId
 * bei PayPal. Doppelte, späte oder vertauschte Meldungen ändern deshalb nichts am Ergebnis.
 * 200, sobald die Signatur stimmt – auch für fremde Abos; PayPal wiederholt alles andere tagelang.
 */
export async function POST(request: Request) {
  if (!paypalWebhookConfigured()) return new Response(null, { status: 404 });
  let event: unknown;
  try {
    event = JSON.parse(await request.text());
  } catch {
    return new Response(null, { status: 400 });
  }
  try {
    if (!(await verifyPaypalWebhook(request.headers, event))) {
      console.warn("PayPal-Webhook mit ungültiger Signatur abgewiesen");
      return new Response(null, { status: 400 });
    }
    const paypalId = await resolveSubscriptionId(event);
    if (paypalId) await syncByPaypalId(paypalId);
  } catch (error) {
    // 5xx: PayPal versucht es später noch einmal – richtig, wenn wir oder PayPal kurz weg waren
    console.error("PayPal-Webhook ließ sich nicht verarbeiten", {
      reason: error instanceof Error ? error.message : "unbekannt",
    });
    return new Response(null, { status: 503 });
  }
  return new Response(null, { status: 200 });
}
