/**
 * Legt bei PayPal Produkt, Monats- und Jahresplan und optional den Webhook an (Phase T).
 * Einmal je Umgebung – Sandbox und Live haben eigene Zugänge, Pläne und Webhooks.
 *
 *   node scripts/paypal-einrichten.ts --env ../../.env.local
 *   node scripts/paypal-einrichten.ts --env ../../deploy/.env --live --webhook https://app.wawisys.com/api/paypal/webhook
 *   node scripts/paypal-einrichten.ts --env ../../deploy/.env --live --nur-ereignisse
 *
 * --nur-ereignisse legt nichts an, sondern setzt beim vorhandenen Webhook (PAYPAL_WEBHOOK_ID)
 * die Ereignisse aus WEBHOOK_EVENTS – nötig, wenn hier eins dazukommt.
 *
 * Die Pläne tragen nur einen Grundpreis; den Betrag jedes Abos setzt lib/paypal.ts beim
 * Abschluss aus packages/db/src/plans.ts. Ein neuer Plan ist nur nötig, wenn sich Takt, Währung
 * oder Steuersatz ändern – nicht bei einem neuen Preis. Ausgegeben werden nur die neuen
 * Kennungen, nie Zugangsdaten.
 */
import { parseArgs } from "node:util";
import { netCents, paypalAmount, VAT_PERCENT } from "@wawisys/db/plans";

const { values: args } = parseArgs({
  options: {
    env: { type: "string" },
    live: { type: "boolean", default: false },
    webhook: { type: "string" },
    "nur-ereignisse": { type: "boolean", default: false },
  },
});

if (args.env) process.loadEnvFile(args.env);
const id = process.env.PAYPAL_CLIENT_ID?.trim();
const secret = process.env.PAYPAL_CLIENT_SECRET?.trim();
if (!id || !secret) {
  console.error("PAYPAL_CLIENT_ID und PAYPAL_CLIENT_SECRET fehlen (--env <datei>).");
  process.exit(1);
}
const base = args.live ? "https://api-m.paypal.com" : "https://api-m.sandbox.paypal.com";

const tokenResponse = await fetch(`${base}/v1/oauth2/token`, {
  method: "POST",
  headers: {
    authorization: `Basic ${Buffer.from(`${id}:${secret}`).toString("base64")}`,
    "content-type": "application/x-www-form-urlencoded",
  },
  body: "grant_type=client_credentials",
});
if (!tokenResponse.ok) {
  console.error(
    `Anmeldung bei PayPal (${args.live ? "Live" : "Sandbox"}) gescheitert: ${tokenResponse.status}`,
  );
  process.exit(1);
}
const { access_token: token } = (await tokenResponse.json()) as { access_token: string };

/** Ereignisse, die den Abgleich anstoßen; Rückbuchung und Erstattung sperren sofort (Len, 26.10.) */
const WEBHOOK_EVENTS = [
  "BILLING.SUBSCRIPTION.ACTIVATED",
  "BILLING.SUBSCRIPTION.UPDATED",
  "BILLING.SUBSCRIPTION.RE-ACTIVATED",
  "BILLING.SUBSCRIPTION.SUSPENDED",
  "BILLING.SUBSCRIPTION.CANCELLED",
  "BILLING.SUBSCRIPTION.EXPIRED",
  "BILLING.SUBSCRIPTION.PAYMENT.FAILED",
  "PAYMENT.SALE.COMPLETED",
  "PAYMENT.SALE.REFUNDED",
  "PAYMENT.SALE.REVERSED",
];

async function post(path: string, body: unknown, method = "POST"): Promise<{ id: string }> {
  const response = await fetch(`${base}${path}`, {
    method,
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!response.ok) {
    console.error(`${path}: ${response.status}`, await response.text());
    process.exit(1);
  }
  return (await response.json()) as { id: string };
}

if (args["nur-ereignisse"]) {
  const webhookId = process.env.PAYPAL_WEBHOOK_ID?.trim();
  if (!webhookId) {
    console.error("PAYPAL_WEBHOOK_ID fehlt – erst einen Webhook anlegen (--webhook <url>).");
    process.exit(1);
  }
  await post(
    `/v1/notifications/webhooks/${encodeURIComponent(webhookId)}`,
    [{ op: "replace", path: "/event_types", value: WEBHOOK_EVENTS.map((name) => ({ name })) }],
    "PATCH",
  );
  console.log(`# Webhook ${webhookId}: ${WEBHOOK_EVENTS.length} Ereignisse gesetzt`);
  process.exit(0);
}

const product = await post("/v1/catalogs/products", {
  name: "wawisys – Warenwirtschaft und Shop",
  description: "Tarife Start, Shop und Team von wawisys.",
  type: "SERVICE",
  category: "SOFTWARE",
  home_url: "https://wawisys.com",
});

function plan(interval: "MONTH" | "YEAR") {
  const billing = interval === "YEAR" ? "yearly" : "monthly";
  return post("/v1/billing/plans", {
    product_id: product.id,
    name: `wawisys ${interval === "YEAR" ? "jährlich" : "monatlich"}`,
    description: "Betrag je Tarif, zzgl. USt, jederzeit kündbar.",
    status: "ACTIVE",
    billing_cycles: [
      {
        frequency: { interval_unit: interval, interval_count: 1 },
        tenure_type: "REGULAR",
        sequence: 1,
        total_cycles: 0,
        // Grundpreis = Tarif Shop; jeder Abschluss setzt seinen eigenen Betrag
        pricing_scheme: {
          fixed_price: { value: paypalAmount(netCents("shop", billing)), currency_code: "EUR" },
        },
      },
    ],
    payment_preferences: {
      auto_bill_outstanding: true,
      // Nach einer fehlgeschlagenen Abbuchung setzt PayPal das Abo aus; ab dann läuft unsere
      // Frist von 30 Tagen (ENTSCHEIDUNGEN.md, Punkt 33)
      payment_failure_threshold: 1,
    },
    // Preise sind netto, PayPal schlägt die USt auf (Len, 26.10.)
    taxes: { percentage: String(VAT_PERCENT), inclusive: false },
  });
}

const monthly = await plan("MONTH");
const yearly = await plan("YEAR");
console.log(`# PayPal ${args.live ? "Live" : "Sandbox"}, Produkt ${product.id}`);
console.log(`PAYPAL_MODE=${args.live ? "live" : "sandbox"}`);
console.log(`PAYPAL_PLAN_MONTHLY=${monthly.id}`);
console.log(`PAYPAL_PLAN_YEARLY=${yearly.id}`);

if (args.webhook) {
  const webhook = await post("/v1/notifications/webhooks", {
    url: args.webhook,
    event_types: WEBHOOK_EVENTS.map((name) => ({ name })),
  });
  console.log(`PAYPAL_WEBHOOK_ID=${webhook.id}`);
} else {
  console.log(
    "# Kein Webhook angelegt (--webhook <url>); lokal reicht der Abgleich nach der Rückkehr.",
  );
}
