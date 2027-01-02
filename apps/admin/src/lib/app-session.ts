import { createHmac, randomBytes, randomUUID } from "node:crypto";

/*
 * Ausweis für die Seite einer App (Sprint F2) und den Abruf ihres Shop-Blocks (F3): kurzlebiges JWT (HS256), signiert mit dem Geheimnis
 * der Verbindung, das die App beim Verbinden bekommen hat. Er sagt der App, welche Firma und welche
 * Person die Seite offen hat – ohne Namen und E-Mail.
 */

export const SESSION_SECONDS = 60;

export function newSessionSecret(): string {
  return `wwss_${randomBytes(32).toString("base64url")}`;
}

const part = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");

export function signAppSession(
  secret: string,
  input: {
    issuer: string;
    clientId: string;
    /** Person in der Verwaltung; „shop“ beim Abruf eines Shop-Blocks (F3) */
    subject: string;
    tenantId: string;
    installationId: string;
  },
  now = Math.floor(Date.now() / 1000),
): string {
  const body = `${part({ alg: "HS256", typ: "JWT" })}.${part({
    iss: input.issuer,
    aud: input.clientId,
    sub: input.subject,
    tenant_id: input.tenantId,
    installation_id: input.installationId,
    iat: now,
    exp: now + SESSION_SECONDS,
    jti: randomUUID(),
  })}`;
  return `${body}.${createHmac("sha256", secret).update(body).digest("base64url")}`;
}
