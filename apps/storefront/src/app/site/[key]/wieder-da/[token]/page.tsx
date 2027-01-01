import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { restockAlertForToken, withTenant } from "@wawisys/db";
import { db } from "@/lib/db";
import { getFront, shopBase } from "@/lib/front";
import { cancelRestockAction, confirmRestockAction } from "../../restock-actions";

export const metadata: Metadata = {
  title: "Bescheid, sobald der Artikel wieder da ist",
  robots: { index: false, follow: false },
};

type Props = {
  params: Promise<{ key: string; token: string }>;
  searchParams: Promise<{ ausgetragen?: string }>;
};

/** Mail „Wieder da“ (C15): bestätigen und austragen per Knopf, weil Mailprogramme Links vorab öffnen */
export default async function RestockAlertPage({ params, searchParams }: Props) {
  const { key, token } = await params;
  const front = await getFront(key);
  if (!front) notFound();
  const { ausgetragen } = await searchParams;
  const alert =
    !ausgetragen && /^[\w-]{20,64}$/.test(token)
      ? await withTenant(db, front.shop.tenantId, (tx) => restockAlertForToken(tx, token))
      : null;
  const base = await shopBase();
  const cancel = (label: string) => (
    <form action={cancelRestockAction}>
      <input type="hidden" name="token" value={token} />
      <button
        type="submit"
        className="flex min-h-12 w-full items-center justify-center rounded-button border border-border font-medium"
      >
        {label}
      </button>
    </form>
  );
  return (
    <div className="mx-auto max-w-lg space-y-5 px-4 py-16">
      <h1 className="font-display text-3xl font-semibold">Wieder da?</h1>
      {ausgetragen ? (
        <p role="status">Erledigt – du bekommst keine Mail, deine Adresse ist gelöscht.</p>
      ) : !alert ? (
        <p role="status">
          Dieser Link gilt nicht mehr – vielleicht haben wir dir schon Bescheid gegeben, oder der
          Link ist älter als 7 Tage. Trag dich beim Artikel bei Bedarf einfach noch einmal ein.
        </p>
      ) : alert.confirmed ? (
        <>
          <p role="status">
            Danke! Sobald „{alert.title}“ wieder da ist, schreiben wir dir einmal an {alert.email}.
            Reserviert ist der Artikel damit nicht.
          </p>
          {cancel("Doch nicht benachrichtigen")}
        </>
      ) : (
        <>
          <p className="text-muted">
            Bitte bestätige mit dem Knopf, dass {front.shop.name} dir einmal an {alert.email}{" "}
            schreiben darf, sobald „{alert.title}“ wieder da ist.
          </p>
          <form action={confirmRestockAction}>
            <input type="hidden" name="token" value={token} />
            <button
              type="submit"
              className="shop-button flex min-h-12 w-full items-center justify-center rounded-button font-medium"
            >
              Ja, Bescheid geben
            </button>
          </form>
          {cancel("Nein, Adresse löschen")}
        </>
      )}
      <p>
        <Link href={base || "/"} className="inline-flex min-h-11 items-center underline">
          Zum Shop
        </Link>
      </p>
    </div>
  );
}
