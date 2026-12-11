import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { newsletterConfirmValid, withTenant } from "@wawisys/db";
import { db } from "@/lib/db";
import { getFront } from "@/lib/front";
import { confirmNewsletterAction } from "../../../newsletter-actions";

export const metadata: Metadata = {
  title: "Newsletter-Anmeldung bestätigen",
  robots: { index: false, follow: false },
};

type Props = {
  params: Promise<{ key: string; token: string }>;
  searchParams: Promise<{ erledigt?: string; ungueltig?: string }>;
};

/** Double-Opt-in (W4): bestätigen per Knopf, weil Mailprogramme Links vorab öffnen */
export default async function ConfirmNewsletterPage({ params, searchParams }: Props) {
  const { key, token } = await params;
  const front = await getFront(key);
  if (!front) notFound();
  const { erledigt, ungueltig } = await searchParams;
  const valid =
    !erledigt &&
    !ungueltig &&
    /^[\w-]{20,64}$/.test(token) &&
    (await withTenant(db, front.shop.tenantId, (tx) => newsletterConfirmValid(tx, token)));
  return (
    <div className="mx-auto max-w-lg space-y-5 px-4 py-16">
      <h1 className="font-display text-3xl font-semibold">Newsletter-Anmeldung</h1>
      {erledigt ? (
        <p role="status">
          Danke! Deine Anmeldung ist bestätigt – ab jetzt bekommst du den Newsletter von{" "}
          {front.shop.name}. Abmelden kannst du dich jederzeit über den Link in jeder Mail.
        </p>
      ) : valid ? (
        <>
          <p className="text-muted">
            Bitte bestätige mit dem Knopf, dass du den Newsletter von {front.shop.name} per E-Mail
            bekommen möchtest.
          </p>
          <form action={confirmNewsletterAction}>
            <input type="hidden" name="token" value={token} />
            <button
              type="submit"
              className="shop-button flex min-h-12 w-full items-center justify-center rounded-button font-medium"
            >
              Anmeldung bestätigen
            </button>
          </form>
        </>
      ) : (
        <p role="status">
          Dieser Link gilt nicht mehr – vielleicht ist die Anmeldung schon bestätigt oder der Link
          ist älter als 7 Tage. Melde dich bei Bedarf einfach noch einmal an.
        </p>
      )}
    </div>
  );
}
