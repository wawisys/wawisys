import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Card } from "@wawisys/ui";
import { NewPasswordForm } from "./form";

// Der Token steht in der Adresse – nicht als Referrer an andere Seiten weitergeben
export const metadata: Metadata = { title: "Neues Passwort", referrer: "no-referrer" };

export default async function NewPasswordPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { token } = await searchParams;
  if (typeof token !== "string" || token.length === 0) redirect("/passwort-vergessen?fehler=link");
  return (
    <Card className="space-y-6">
      <h1 className="text-xl font-semibold">Neues Passwort festlegen</h1>
      <p className="text-sm text-muted">
        Mindestens 10 Zeichen. Danach meldest du dich mit dem neuen Passwort an; alle anderen
        Anmeldungen werden beendet.
      </p>
      <NewPasswordForm token={token} />
      <p className="text-center text-sm text-muted">
        <Link
          href="/passwort-vergessen"
          className="font-medium text-brand underline-offset-4 hover:underline"
        >
          Neuen Link anfordern
        </Link>
      </p>
    </Card>
  );
}
