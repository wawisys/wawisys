import { z } from "zod";
import { getCustomerGroup, groupPriceList, withTenant } from "@wawisys/db";
import { formatPriceInput } from "@wawisys/db/catalog";
import { formatTiers, netPrice } from "@wawisys/db/groups";
import { slugify } from "@wawisys/db/slug";
import { toCsv } from "@/lib/csv";
import { db } from "@/lib/db";
import { allowed, getTenantContext } from "@/lib/session";

/** Preisliste der Gruppe als CSV (Sprint C17): alle Varianten, zum Ausfüllen und Wiederhochladen */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const context = await getTenantContext();
  if (!context) return new Response("Nicht angemeldet.", { status: 401 });
  if (!allowed(context, "customers:read"))
    return new Response("Keine Berechtigung.", { status: 403 });
  const id = z.uuid().safeParse((await params).id);
  const data = id.success
    ? await withTenant(db, context.tenant.tenantId, async (tx) => {
        const group = await getCustomerGroup(tx, id.data);
        return group ? { group, rows: await groupPriceList(tx, group.id, { all: true }) } : null;
      })
    : null;
  if (!data) return new Response("Gruppe nicht gefunden.", { status: 404 });
  const { group, rows } = data;
  const kind = group.showNet ? "netto" : "brutto";
  const csv = toCsv([
    [
      "Artikelnummer",
      "Artikel",
      "Variante",
      `Normaler Preis ${kind}`,
      `Gruppenpreis ${kind}`,
      "Staffelpreise",
    ],
    ...rows.map((r) => {
      const shown = (gross: number) => (group.showNet ? netPrice(gross, r.taxRate) : gross);
      return [
        r.sku,
        r.productTitle,
        r.label,
        formatPriceInput(shown(r.listPrice)),
        r.priceGross === null ? "" : formatPriceInput(shown(r.priceGross)),
        formatTiers(
          r.tiers.map((t) => ("percent" in t ? t : { ...t, priceGross: shown(t.priceGross) })),
        ),
      ];
    }),
  ]);
  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="preisliste-${slugify(group.name) || "gruppe"}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
