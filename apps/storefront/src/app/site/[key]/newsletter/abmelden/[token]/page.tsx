import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getFront } from "@/lib/front";
import { unsubscribeNewsletterAction } from "../../../newsletter-actions";

export const metadata: Metadata = {
  title: "Vom Newsletter abmelden",
  robots: { index: false, follow: false },
};

type Props = {
  params: Promise<{ key: string; token: string }>;
  searchParams: Promise<{ erledigt?: string }>;
};

/** Abmelden vom Newsletter (W4) – per Knopf, weil Mailprogramme Links vorab öffnen */
export default async function UnsubscribeNewsletterPage({ params, searchParams }: Props) {
  const { key, token } = await params;
  const front = await getFront(key);
  if (!front) notFound();
  const { erledigt } = await searchParams;
  return (
    <div className="mx-auto max-w-lg space-y-5 px-4 py-16">
      <h1 className="font-display text-3xl font-semibold">Vom Newsletter abmelden</h1>
      {erledigt ? (
        <p role="status">Erledigt – du bekommst keinen Newsletter von {front.shop.name} mehr.</p>
      ) : (
        <>
          <p className="text-muted">
            Mit dem Knopf meldest du dich vom Newsletter von {front.shop.name} ab. Bestell- und
            Versandmails bekommst du weiter.
          </p>
          <form action={unsubscribeNewsletterAction}>
            <input type="hidden" name="token" value={token} />
            <button
              type="submit"
              className="shop-button flex min-h-12 w-full items-center justify-center rounded-button font-medium"
            >
              Abmelden
            </button>
          </form>
        </>
      )}
    </div>
  );
}
