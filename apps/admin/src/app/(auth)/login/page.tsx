import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Alert, Card } from "@wawisys/ui";
import { CONNECT_PATH } from "@/lib/custom-apps";
import { oauthResumePath, safeNext } from "@/lib/oauth";
import { getSession } from "@/lib/session";
import { LoginForms } from "./login-forms";
import { PublicTracking } from "@/components/public-tracking";

export const metadata: Metadata = { title: "Anmelden" };

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  // Anmeldung für den Claude-Connector: danach zurück zur OAuth-Anfrage
  const oauth = await oauthResumePath(params);
  // Von einer Einladung: danach dorthin zurück
  const invitation =
    typeof params.weiter === "string" && /^\/einladung\/[A-Za-z0-9_-]{43}$/.test(params.weiter)
      ? params.weiter
      : null;
  // Vom Installationslink einer eigenen App (F1): danach dorthin zurück
  const install =
    typeof params.weiter === "string" && params.weiter.startsWith(`${CONNECT_PATH}?`)
      ? safeNext(params.weiter)
      : null;
  const next = oauth ?? invitation ?? install ?? "/";
  if (await getSession()) redirect(next);
  const fehler = typeof params.fehler === "string" ? params.fehler : undefined;
  return (
    <PublicTracking>
      <Card className="space-y-6">
        <h1 className="text-xl font-semibold">Anmelden</h1>
        {oauth ? (
          <p className="text-sm text-muted">
            Melde dich an, um Claude mit wawisys zu verbinden. Danach wählst du die Firma und
            bestätigst den Zugriff.
          </p>
        ) : null}
        {invitation ? (
          <p className="text-sm text-muted">Melde dich an, um der Einladung zu folgen.</p>
        ) : null}
        {install ? (
          <p className="text-sm text-muted">
            Melde dich an, um eine App mit deiner Firma zu verbinden. Danach siehst du ihre Rechte
            und entscheidest.
          </p>
        ) : null}
        {fehler === "link" ? (
          <Alert tone="danger">Der Anmeldelink ist abgelaufen oder wurde schon benutzt.</Alert>
        ) : null}
        {params.passwort === "neu" ? (
          <Alert tone="success">
            Dein neues Passwort ist gespeichert. Melde dich jetzt damit an.
          </Alert>
        ) : null}
        <LoginForms next={next} />
        <p className="text-center text-sm text-muted">
          Neu hier?{" "}
          <Link
            href="/registrieren"
            className="font-medium text-brand underline-offset-4 hover:underline"
          >
            Firma registrieren
          </Link>
        </p>
      </Card>
    </PublicTracking>
  );
}
