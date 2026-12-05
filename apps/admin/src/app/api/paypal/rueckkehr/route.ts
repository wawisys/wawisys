import { NextResponse } from "next/server";
import { z } from "zod";
import { abandonPendingSubscription, withTenant } from "@wawisys/db";
import { syncOwnSubscription, TARIFF_PATH } from "@/lib/billing";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { allowed, getTenantContext } from "@/lib/session";

/**
 * Rückkehr von PayPal nach der Bestätigung oder dem Abbruch (`abbruch=1`). Die Adresse ist eine Eingabe: Sie sagt nur, welches
 * Abo der eigenen Firma abgeglichen werden soll – den Stand holt syncOwnSubscription bei PayPal.
 */
export async function GET(request: Request) {
  const back = (hint: string) =>
    NextResponse.redirect(`${env.APP_URL}${TARIFF_PATH}?hinweis=${hint}`);
  const context = await getTenantContext();
  if (!context) return NextResponse.redirect(`${env.APP_URL}/login`);
  if (!allowed(context, "billing:write")) return NextResponse.redirect(`${env.APP_URL}/`);
  const params = new URL(request.url).searchParams;
  const id = z.uuid().safeParse(params.get("abo"));
  if (!id.success) return back("fehler");
  if (params.get("abbruch") === "1") {
    // RLS: nur ein offener Abschluss der eigenen Firma
    await withTenant(db, context.tenant.tenantId, (tx) => abandonPendingSubscription(tx, id.data));
    return back("abgebrochen");
  }
  try {
    const row = await syncOwnSubscription(context.tenant.tenantId, id.data);
    if (!row) return back("fehler");
    if (row.status !== "active") return back("wartet");
    // Tarifwechsel (T2): Downgrade gilt erst zum Laufzeitende, Upgrade sofort
    return back(row.startsAt ? "geplant" : row.replacesId ? "gewechselt" : "aktiv");
  } catch (error) {
    console.error("Rückkehr von PayPal ließ sich nicht abgleichen", {
      reason: error instanceof Error ? error.message : "unbekannt",
    });
    // Der Webhook holt es nach; bis dahin steht das Abo auf „wartet“
    return back("wartet");
  }
}
