import type { Metadata } from "next";
import Link from "next/link";
import { Card } from "@wawisys/ui";
import { PublicTracking } from "@/components/public-tracking";

export const metadata: Metadata = { title: "Postfach prüfen" };

export default async function CheckMailPage({
  searchParams,
}: {
  searchParams: Promise<{ email?: string }>;
}) {
  const { email } = await searchParams;
  return (
    <PublicTracking conversion>
      <Card className="space-y-4">
        <h1 className="text-xl font-semibold">Fast geschafft</h1>
        <p className="text-sm leading-relaxed">
          Wir haben einen Bestätigungslink an <strong>{email ?? "deine Adresse"}</strong> geschickt.
          Nach dem Klick legen wir deine Firma und deinen Shop an und melden dich an.
        </p>
        <p className="text-sm text-muted">
          Keine Mail? Schau im Spam-Ordner nach oder{" "}
          <Link href="/login" className="font-medium text-brand underline-offset-4 hover:underline">
            melde dich an
          </Link>{" "}
          – dann schicken wir den Link erneut.
        </p>
      </Card>
    </PublicTracking>
  );
}
