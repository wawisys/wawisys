import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { eq, invitationByToken, ROLES, schema, sql } from "@wawisys/db";
import { Alert, Card, buttonClass } from "@wawisys/ui";
import { db } from "@/lib/db";
import { getSession } from "@/lib/session";
import { hashInvitationToken, isExpired, isInvitationToken } from "@/lib/team";
import { signOut } from "../../actions";
import { CreateAccountForm, JoinForm } from "./forms";

export const metadata: Metadata = { title: "Einladung", robots: { index: false } };

export default async function InvitationPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (!isInvitationToken(token)) notFound();
  const invitation = await invitationByToken(db, hashInvitationToken(token));
  if (!invitation) notFound();

  const problem = invitation.acceptedAt
    ? "Diese Einladung wurde schon angenommen."
    : invitation.revokedAt
      ? "Diese Einladung wurde zurückgezogen."
      : isExpired(invitation.expiresAt)
        ? "Diese Einladung ist abgelaufen – bitte um eine neue."
        : null;
  const role = ROLES[invitation.role];
  const session = await getSession();
  const path = `/einladung/${token}`;

  let body;
  if (problem) {
    body = (
      <>
        <Alert tone="danger">{problem}</Alert>
        <Link href="/login" className={buttonClass("secondary", "w-full")}>
          Zur Anmeldung
        </Link>
      </>
    );
  } else if (session) {
    body =
      session.user.email.toLowerCase() === invitation.email ? (
        <JoinForm token={token} />
      ) : (
        <>
          <Alert tone="danger">
            Du bist als {session.user.email} angemeldet, die Einladung gilt aber für{" "}
            {invitation.email}.
          </Alert>
          <form action={signOut}>
            <input type="hidden" name="weiter" value={path} />
            <button type="submit" className={buttonClass("secondary", "w-full")}>
              Abmelden und mit der eingeladenen Adresse anmelden
            </button>
          </form>
        </>
      );
  } else {
    const [existing] = await db
      .select({ id: schema.user.id })
      .from(schema.user)
      .where(eq(sql`lower(${schema.user.email})`, invitation.email));
    body = existing ? (
      <>
        <p className="text-sm text-muted">
          Zu {invitation.email} gibt es schon ein Konto. Melde dich an, dann trittst du bei.
        </p>
        <Link
          href={`/login?weiter=${encodeURIComponent(path)}`}
          className={buttonClass("primary", "w-full")}
        >
          Anmelden
        </Link>
      </>
    ) : (
      <CreateAccountForm token={token} email={invitation.email} />
    );
  }

  return (
    <Card className="space-y-6">
      <div className="space-y-2">
        <h1 className="text-xl font-semibold">Einladung von {invitation.tenantName}</h1>
        <p className="text-sm text-muted">
          Rolle <span className="font-medium text-text">{role.label}</span>: {role.description}.
        </p>
      </div>
      {body}
    </Card>
  );
}
