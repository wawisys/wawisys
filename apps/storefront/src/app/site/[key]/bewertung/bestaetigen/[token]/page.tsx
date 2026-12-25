import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { reviewForToken, withTenant } from "@wawisys/db";
import { Stars } from "@/components/reviews/stars";
import { db } from "@/lib/db";
import { getFront, shopBase } from "@/lib/front";
import { confirmReviewAction } from "../../../review-actions";

export const metadata: Metadata = {
  title: "Bewertung bestätigen",
  robots: { index: false, follow: false },
};

type Props = { params: Promise<{ key: string; token: string }> };

/** Bestätigungslink aus der Mail (Phase R1): zeigt die Bewertung, bestätigt erst per Knopf */
export default async function ConfirmReviewPage({ params }: Props) {
  const { key, token } = await params;
  const front = await getFront(key);
  if (!front) notFound();
  const base = await shopBase();
  const review = /^[\w-]{20,64}$/.test(token)
    ? await withTenant(db, front.shop.tenantId, (tx) => reviewForToken(tx, token))
    : null;
  return (
    <div className="mx-auto max-w-lg space-y-5 px-4 py-16">
      <h1 className="font-display text-3xl font-semibold">Bewertung bestätigen</h1>
      {review ? (
        <>
          <div className="space-y-2 rounded-card bg-surface-2 p-4">
            <p className="text-sm text-muted">
              {review.productTitle
                ? `Deine Bewertung zu „${review.productTitle}“`
                : `Deine Bewertung von ${front.shop.name}`}
            </p>
            <Stars value={review.rating} size="size-5" />
            {review.title ? <p className="font-semibold">{review.title}</p> : null}
          </div>
          <form action={confirmReviewAction}>
            <input type="hidden" name="token" value={token} />
            <button
              type="submit"
              className="shop-button flex min-h-12 w-full items-center justify-center rounded-button font-medium"
            >
              Bewertung bestätigen
            </button>
          </form>
        </>
      ) : (
        <>
          <p className="text-muted">
            Dieser Link ist nicht mehr gültig – die Bewertung ist schon bestätigt oder der Link ist
            älter als 7 Tage.
          </p>
          <Link
            href={base || "/"}
            className="inline-flex min-h-11 items-center rounded-button border border-border px-5 text-sm font-medium"
          >
            Zum Shop
          </Link>
        </>
      )}
    </div>
  );
}
