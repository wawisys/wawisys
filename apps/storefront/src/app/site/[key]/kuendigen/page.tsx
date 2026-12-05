import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getFront } from "@/lib/front";
import { CancelForm } from "./cancel-form";

/*
 * Kündigungsbutton nach § 312k BGB (Sprint S2): ohne Login über „Verträge hier kündigen“ im Fuß,
 * Angaben zur Kündigung, Bestätigung über „Jetzt kündigen“, Eingangsbestätigung auf der Seite und
 * per Mail. Das Kundenportal mit Login per Link folgt in S4.
 */

export const metadata: Metadata = {
  title: "Verträge hier kündigen",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default async function CancelPage({ params }: { params: Promise<{ key: string }> }) {
  const front = await getFront((await params).key);
  if (!front) notFound();
  return (
    <div className="mx-auto max-w-xl space-y-6 px-4 py-10">
      <h1 className="font-display text-3xl font-semibold tracking-tight">Verträge hier kündigen</h1>
      <p className="text-muted">
        Hier kannst du dein Abo bei {front.shop.name} kündigen – ohne Kundenkonto. Die Abo-Nummer
        steht in der Bestätigungsmail zu deinem Abo.
      </p>
      <CancelForm />
    </div>
  );
}
