import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getFront } from "@/lib/front";
import { optOutReviewsAction } from "../../../review-actions";

export const metadata: Metadata = {
  title: "Keine Bitten um Bewertung mehr",
  robots: { index: false, follow: false },
};

type Props = {
  params: Promise<{ key: string; token: string }>;
  searchParams: Promise<{ erledigt?: string }>;
};

/** Abmelden von Bitten um Bewertung (R2) – per Knopf, weil Mailprogramme Links vorab öffnen */
export default async function OptOutPage({ params, searchParams }: Props) {
  const { key, token } = await params;
  const front = await getFront(key);
  if (!front) notFound();
  const { erledigt } = await searchParams;
  return (
    <div className="mx-auto max-w-lg space-y-5 px-4 py-16">
      <h1 className="font-display text-3xl font-semibold">Keine Bitten um Bewertung mehr</h1>
      {erledigt ? (
        <p role="status">
          Erledigt – {front.shop.name} schickt dir keine Bitten um Bewertung mehr.
        </p>
      ) : (
        <>
          <p className="text-muted">
            Mit dem Knopf meldest du dich von allen künftigen Bitten um Bewertung von{" "}
            {front.shop.name} ab. Bestellbestätigungen und Versandmails bekommst du weiter.
          </p>
          <form action={optOutReviewsAction}>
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
