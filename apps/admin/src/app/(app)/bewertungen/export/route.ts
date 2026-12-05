import { exportReviews, schema, withTenant } from "@wawisys/db";
import { imageUrl } from "@wawisys/media/srcset";
import { db } from "@/lib/db";
import { toCsv } from "@/lib/csv";
import { allowed, getTenantContext } from "@/lib/session";
import { shopUrl } from "@/lib/urls";

const CURATED: Record<string, string> = { published: "ok", pending: "not-yet" };

/** „2024-05-01 12:34:56 UTC“ wie im Judge.me-Export */
function stamp(date: Date | null): string {
  return date ? `${date.toISOString().slice(0, 19).replace("T", " ")} UTC` : "";
}

/**
 * Alle Bewertungen als CSV im Judge.me-Format (Komma, Spalten wie dessen Export) – lässt sich dort
 * und hier wieder einlesen. Enthält die E-Mail-Adressen, darum nur mit dem Recht für Bewertungen.
 */
export async function GET() {
  const context = await getTenantContext();
  if (!context) return new Response("Nicht angemeldet.", { status: 401 });
  if (!allowed(context, "reviews:write"))
    return new Response("Keine Berechtigung.", { status: 403 });
  const { reviews, shop } = await withTenant(db, context.tenant.tenantId, async (tx) => ({
    reviews: await exportReviews(tx),
    shop: (await tx.select({ slug: schema.shops.slug }).from(schema.shops).limit(1))[0],
  }));
  const base = shop ? shopUrl(shop.slug) : "";

  const rows = [
    [
      "title",
      "body",
      "rating",
      "review_date",
      "source",
      "curated",
      "reviewer_name",
      "reviewer_email",
      "product_id",
      "product_handle",
      "product_sku",
      "product_title",
      "reply",
      "reply_date",
      "picture_urls",
      "verified_purchase",
    ],
    ...reviews.map((r) => [
      r.title,
      r.body,
      r.rating,
      stamp(r.publishedAt ?? r.createdAt),
      r.importedFrom ?? "wawisys",
      CURATED[r.status] ?? (r.flag === "Werbung oder Spam" ? "spam" : "not-yet"),
      r.name,
      // Ersatzadressen (anonymisiert, Import ohne Adresse) gehören nicht in den Export
      r.email.endsWith(".invalid") ? "" : r.email,
      // Judge.me meint die Shopify-Nummer – die gibt es hier nicht, der Handle genügt
      "",
      r.productSlug,
      r.sku,
      r.productTitle,
      r.reply,
      stamp(r.repliedAt),
      base
        ? r.media.map((m) => `${base}${imageUrl(m, Math.max(...m.widths), "webp")}`).join(",")
        : "",
      r.verified ? "true" : "false",
    ]),
  ];
  const date = new Date().toISOString().slice(0, 10);
  return new Response(toCsv(rows, ","), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="bewertungen-${date}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
