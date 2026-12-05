import type { Metadata } from "next";
import { Card } from "@wawisys/ui";
import { PageHeader } from "@/components/page-header";
import { requireSession } from "@/lib/session";
import { ChangePasswordForm } from "./form";

export const metadata: Metadata = { title: "Passwort ändern" };

export default async function ChangePasswordPage() {
  const session = await requireSession();
  return (
    <>
      <PageHeader title="Passwort ändern" />
      <Card className="max-w-lg space-y-4">
        <p className="text-sm text-muted">
          Für dein Konto {session.user.email}. Nach dem Ändern bleibst du hier angemeldet, alle
          anderen Geräte werden abgemeldet. Wir schicken dir zur Sicherheit eine Bestätigung per
          Mail.
        </p>
        <ChangePasswordForm />
      </Card>
    </>
  );
}
