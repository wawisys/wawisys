import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Alert, Card } from "@wawisys/ui";
import { getSession } from "@/lib/session";
import { ForgotPasswordForm } from "./form";

export const metadata: Metadata = { title: "Passwort vergessen" };

export default async function ForgotPasswordPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  if (await getSession()) redirect("/einstellungen/passwort");
  const params = await searchParams;
  const expired = params.fehler === "link";
  return (
    <Card className="space-y-6">
      <h1 className="text-xl font-semibold">Passwort vergessen</h1>
      {expired ? (
        <Alert tone="danger">
          Der Link ist abgelaufen oder wurde schon benutzt. Fordere hier einen neuen an.
        </Alert>
      ) : null}
      <p className="text-sm text-muted">
        Gib die E-Mail-Adresse deines Kontos ein. Wir schicken dir einen Link, mit dem du ein neues
        Passwort festlegst.
      </p>
      <ForgotPasswordForm />
      <p className="text-center text-sm text-muted">
        <Link href="/login" className="font-medium text-brand underline-offset-4 hover:underline">
          Zurück zur Anmeldung
        </Link>
      </p>
    </Card>
  );
}
