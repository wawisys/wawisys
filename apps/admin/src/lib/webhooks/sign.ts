import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

/*
 * Signatur wie bei Stripe: HMAC-SHA256 über „<zeitstempel>.<body>“. Empfänger prüfen sie mit dem
 * Geheimnis, das beim Anlegen einmal angezeigt wird, und verwerfen alte Zeitstempel (Replay).
 * Header: X-Wawisys-Signature: t=<sekunden>,v1=<hex>
 */

export function newWebhookSecret(): string {
  return `whsec_${randomBytes(24).toString("base64url")}`;
}

export function signatureHeader(
  secret: string,
  body: string,
  timestamp = Math.floor(Date.now() / 1000),
): string {
  const mac = createHmac("sha256", secret).update(`${timestamp}.${body}`).digest("hex");
  return `t=${timestamp},v1=${mac}`;
}

/** Prüffunktion für Empfänger (auch in der Doku als Beispiel). */
export function verifySignature(
  secret: string,
  body: string,
  header: string,
  toleranceSeconds = 300,
): boolean {
  const parts = Object.fromEntries(header.split(",").map((p) => p.split("=") as [string, string]));
  const t = Number(parts.t);
  if (!Number.isFinite(t) || Math.abs(Date.now() / 1000 - t) > toleranceSeconds || !parts.v1)
    return false;
  const expected = Buffer.from(signatureHeader(secret, body, t).split("v1=")[1]!, "hex");
  const given = Buffer.from(parts.v1, "hex");
  return expected.length === given.length && timingSafeEqual(expected, given);
}
