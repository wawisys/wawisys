import { createHash, randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { ROLES, type Role } from "@wawisys/db";
import { env } from "./env";
import { buttonMail, sendMail } from "./mail";
import { TENANT_COOKIE } from "./session";

export const INVITATION_DAYS = 7;

/** Einladungslink: Klartext nur in der Mail, in der Datenbank der SHA-256-Hash */
export function generateInvitationToken(): { token: string; hash: string } {
  const token = randomBytes(32).toString("base64url");
  return { token, hash: hashInvitationToken(token) };
}

export function hashInvitationToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export function isInvitationToken(value: string): boolean {
  return /^[A-Za-z0-9_-]{43}$/.test(value);
}

export async function sendInvitationMail(input: {
  to: string;
  token: string;
  tenantName: string;
  role: Role;
  invitedBy: string;
}): Promise<void> {
  const url = new URL(`/einladung/${input.token}`, env.APP_URL).toString();
  await sendMail({
    to: input.to,
    subject: `Einladung ins Team von ${input.tenantName}`,
    ...buttonMail({
      heading: `${input.tenantName} lädt dich ein`,
      intro: `${input.invitedBy} hat dich als „${ROLES[input.role].label}“ in die Warenwirtschaft von ${input.tenantName} eingeladen (${ROLES[input.role].description}).`,
      button: "Einladung annehmen",
      url,
      outro: `Der Link gilt ${INVITATION_DAYS} Tage und nur für diese Adresse. Kennst du die Firma nicht, ignoriere diese Mail.`,
    }),
  });
}

/** Nach dem Beitritt gleich in der neuen Firma arbeiten */
export async function selectTenant(tenantId: string): Promise<void> {
  (await cookies()).set(TENANT_COOKIE, tenantId, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
  });
}

export function isExpired(expiresAt: Date): boolean {
  return expiresAt.getTime() <= Date.now();
}
