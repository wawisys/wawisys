import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getFront } from "@/lib/front";
import { isReturnPath } from "@/lib/portal";
import { confirmLinkAction } from "../../actions";

/*
 * Anmeldelink aus der Mail (Sprint C11). Erst der Knopf löst ihn ein – Mail-Scanner, die Links
 * vorab öffnen, verbrauchen ihn so nicht.
 */

export const metadata: Metadata = {
  title: "Anmelden",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default async function LinkPage({
  params,
  searchParams,
}: {
  params: Promise<{ key: string; token: string }>;
  searchParams: Promise<{ weiter?: string }>;
}) {
  const { key, token } = await params;
  const front = await getFront(key);
  if (!front || !/^[A-Za-z0-9_-]{20,100}$/.test(token)) notFound();
  const { weiter } = await searchParams;
  return (
    <div className="mx-auto max-w-xl space-y-6 px-4 py-10">
      <h1 className="font-display text-3xl font-semibold tracking-tight">
        Bei {front.shop.name} anmelden
      </h1>
      <p className="text-muted">
        Tippe auf den Knopf, um dich anzumelden. Danach kannst du dein Passwort festlegen oder
        ändern.
      </p>
      <form action={confirmLinkAction}>
        <input type="hidden" name="token" value={token} />
        {isReturnPath(weiter) ? <input type="hidden" name="weiter" value={weiter} /> : null}
        <button type="submit" className="shop-button min-h-12 w-full rounded-button font-medium">
          Jetzt anmelden
        </button>
      </form>
    </div>
  );
}
