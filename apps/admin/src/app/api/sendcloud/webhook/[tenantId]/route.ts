import { z } from "zod";
import { getShippingAccount, updateShippingLabelStatus, withTenant } from "@wawisys/db";
import { db } from "@/lib/db";
import { open } from "@/lib/secret-box";
import { parseParcelStatus, verifySendcloudSignature } from "@/lib/sendcloud";

/**
 * Zustellstatus von Sendcloud (P1 Schritt 3). Jede Firma hat ihre eigene Adresse; die Signatur
 * wird mit genau ihrem Secret Key geprüft – damit ist die Firma aus der Adresse bestätigt. Pakete,
 * die wawisys nicht kennt (z. B. direkt in Sendcloud erstellt), werden still bestätigt.
 */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ tenantId: string }> },
) {
  const tenantId = z.uuid().safeParse((await params).tenantId);
  if (!tenantId.success) return new Response("Nicht gefunden.", { status: 404 });
  const body = await request.text();
  if (body.length > 256 * 1024) return new Response("Zu groß.", { status: 413 });
  const account = await withTenant(db, tenantId.data, (tx) => getShippingAccount(tx));
  if (!account) return new Response("Nicht gefunden.", { status: 404 });
  const secret = open(account.secretEncrypted, "shipping_accounts.secret_encrypted", tenantId.data);
  if (!verifySendcloudSignature(body, request.headers.get("sendcloud-signature"), secret))
    return new Response("Signatur ungültig.", { status: 401 });
  let json: unknown;
  try {
    json = JSON.parse(body);
  } catch {
    return new Response("Ungültig.", { status: 400 });
  }
  const event = parseParcelStatus(json);
  if (event) {
    await withTenant(db, tenantId.data, (tx) =>
      updateShippingLabelStatus(tx, event.parcelId, {
        id: event.statusId,
        message: event.message,
        at: event.at,
      }),
    );
  }
  return new Response(null, { status: 204 });
}
