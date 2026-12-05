import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { eq, listUserTenants, schema } from "@wawisys/db";
import { Card } from "@wawisys/ui";
import { db } from "@/lib/db";
import { requireSession } from "@/lib/session";
import { shopUrlTemplate } from "@/lib/urls";
import { OnboardingForm } from "./onboarding-form";

export const metadata: Metadata = { title: "Firma anlegen" };

/**
 * Konto ohne Tenant: Der Slug aus der Registrierung war beim Bestätigen schon vergeben, oder das
 * Konto ist anders entstanden. Vorausgefüllt mit den Angaben aus der Registrierung.
 */
export default async function OnboardingPage() {
  const session = await requireSession();
  if ((await listUserTenants(db, session.user.id)).length > 0) redirect("/");
  const user = await db.query.user.findFirst({ where: eq(schema.user.id, session.user.id) });
  // Beispieladresse mit Platzhalter, damit das Formular die echte Basis-Domain zeigt
  const exampleUrl = shopUrlTemplate();
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col justify-center px-4 py-10">
      <Card className="space-y-6">
        <div className="space-y-1">
          <h1 className="text-xl font-semibold">Firma anlegen</h1>
          <p className="text-sm text-muted">Noch ein Schritt, dann ist dein Shop erreichbar.</p>
        </div>
        <OnboardingForm
          exampleUrl={exampleUrl}
          companyName={user?.signupCompany ?? ""}
          slug={user?.signupSlug ?? ""}
        />
      </Card>
    </main>
  );
}
