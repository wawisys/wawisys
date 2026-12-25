import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  getReviewSettings,
  questionsForProduct,
  reviewRequestForToken,
  withTenant,
  type ReviewQuestionRule,
} from "@wawisys/db";
import { RequestReviewForm } from "@/components/reviews/request-review-form";
import { db } from "@/lib/db";
import { getFront, shopBase } from "@/lib/front";

export const metadata: Metadata = { title: "Bewerten", robots: { index: false, follow: false } };

type Props = { params: Promise<{ key: string; token: string }> };

/** Seite aus der Bitte um Bewertung (R2): alle Artikel der Bestellung, ohne Login */
export default async function RequestReviewPage({ params }: Props) {
  const { key, token } = await params;
  const front = await getFront(key);
  if (!front) notFound();
  const base = await shopBase();
  const data = /^[\w-]{20,64}$/.test(token)
    ? await withTenant(db, front.shop.tenantId, async (tx) => {
        if (!(await getReviewSettings(tx)).enabled) return null;
        const request = await reviewRequestForToken(tx, token);
        if (!request) return null;
        // Eigene Fragen je Artikel (R3)
        const questions = new Map<string, ReviewQuestionRule[]>();
        for (const p of request.products)
          questions.set(p.productId, await questionsForProduct(tx, p.productId));
        return { ...request, questions };
      })
    : null;

  if (!data) {
    return (
      <div className="mx-auto max-w-lg space-y-5 px-4 py-16">
        <h1 className="font-display text-3xl font-semibold">Bewerten</h1>
        <p className="text-muted">
          Dieser Link ist nicht mehr gültig – er ist älter als 60 Tage oder die Bestellung wurde
          storniert.
        </p>
        <Link
          href={base || "/"}
          className="inline-flex min-h-11 items-center rounded-button border border-border px-5 text-sm font-medium"
        >
          Zum Shop
        </Link>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-2xl space-y-8 px-4 py-10">
      <div className="space-y-2">
        <h1 className="font-display text-3xl font-semibold">Wie zufrieden bist du?</h1>
        <p className="text-muted">
          Deine Bestellung {data.orderNumber} bei {front.shop.name}. Bewerte so viele Artikel, wie
          du magst – jede ehrliche Meinung hilft.
        </p>
      </div>
      <ul className="space-y-6">
        {data.products.map((p) => (
          <li key={p.productId} className="space-y-4 rounded-card border border-border p-4">
            <h2 className="font-display text-xl font-semibold">
              <Link href={`${base}/produkt/${p.slug}`} className="hover:underline">
                {p.title}
              </Link>
            </h2>
            {p.reviewed ? (
              <p className="text-sm text-muted">Schon bewertet – danke!</p>
            ) : (
              <RequestReviewForm
                token={token}
                productId={p.productId}
                name={data.name}
                base={base}
                questions={data.questions.get(p.productId) ?? []}
              />
            )}
          </li>
        ))}
        {/* Shopbewertung (R4): freiwillig, eine je Adresse */}
        <li className="space-y-4 rounded-card border border-border p-4">
          <div className="space-y-1">
            <h2 className="font-display text-xl font-semibold">
              Wie war dein Einkauf bei {front.shop.name}?
            </h2>
            <p className="text-sm text-muted">
              Freiwillig: Bewerte Service und Versand. Das erscheint auf der Seite „Bewertungen“.
            </p>
          </div>
          {data.shopReviewed ? (
            <p className="text-sm text-muted">Schon bewertet – danke!</p>
          ) : (
            <RequestReviewForm
              token={token}
              productId={null}
              name={data.name}
              base={base}
              questions={[]}
            />
          )}
        </li>
      </ul>
    </div>
  );
}
