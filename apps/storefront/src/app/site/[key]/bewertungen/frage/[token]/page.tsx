import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { questionForToken, withTenant } from "@wawisys/db";
import { db } from "@/lib/db";
import { getFront, shopBase } from "@/lib/front";
import { confirmQuestionAction } from "../../../review-actions";

export const metadata: Metadata = {
  title: "Frage bestätigen",
  robots: { index: false, follow: false },
};

type Props = { params: Promise<{ key: string; token: string }> };

/** Bestätigungslink aus der Mail (Sprint R4): zeigt die Frage, bestätigt erst per Knopf */
export default async function ConfirmQuestionPage({ params }: Props) {
  const { key, token } = await params;
  const front = await getFront(key);
  if (!front) notFound();
  const base = await shopBase();
  const question = /^[\w-]{20,64}$/.test(token)
    ? await withTenant(db, front.shop.tenantId, (tx) => questionForToken(tx, token))
    : null;
  return (
    <div className="mx-auto max-w-lg space-y-5 px-4 py-16">
      <h1 className="font-display text-3xl font-semibold">Frage bestätigen</h1>
      {question ? (
        <>
          <div className="space-y-2 rounded-card bg-surface-2 p-4">
            <p className="text-sm text-muted">Deine Frage zu „{question.productTitle}“</p>
            <p className="whitespace-pre-line">{question.question}</p>
          </div>
          <form action={confirmQuestionAction}>
            <input type="hidden" name="token" value={token} />
            <button
              type="submit"
              className="shop-button flex min-h-12 w-full items-center justify-center rounded-button font-medium"
            >
              Frage bestätigen
            </button>
          </form>
          <p className="text-sm text-muted">
            Danach geht die Frage an {front.shop.name}. Die Antwort bekommst du per Mail; mit
            Antwort erscheint die Frage auch beim Artikel.
          </p>
        </>
      ) : (
        <>
          <p className="text-muted">
            Dieser Link ist nicht mehr gültig – die Frage ist schon bestätigt oder der Link ist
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
