import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import {
  eq,
  getProduct,
  listReorderRules,
  listSuppliers,
  reorderConfig,
  REORDER_MODE_LABELS,
  schema,
  stockForVariants,
  suppliersOfVariant,
  variantLabel,
  withTenant,
} from "@wawisys/db";
import { Alert, Card } from "@wawisys/ui";
import { ConfirmButton } from "@/components/confirm-button";
import { PageHeader } from "@/components/page-header";
import { db } from "@/lib/db";
import { allowed, requirePermission } from "@/lib/session";
import { deleteReorderRuleAction } from "../actions";
import { RuleForm } from "../forms";

export const metadata: Metadata = { title: "Regel – Nachbestellen" };

/** Regel eines Artikels: Mindestbestand, feste Menge, Lieferant, Adresse, Freigabe (M21) */
export default async function ReorderRulePage({
  params,
}: {
  params: Promise<{ variantId: string }>;
}) {
  const context = await requirePermission("automations:approve");
  const write = allowed(context, "purchasing:write");
  const id = z.uuid().safeParse((await params).variantId);
  if (!id.success) notFound();
  const data = await withTenant(db, context.tenant.tenantId, async (tx) => {
    const [variant] = await tx
      .select()
      .from(schema.variants)
      .where(eq(schema.variants.id, id.data));
    const product = variant ? await getProduct(tx, variant.productId) : null;
    if (!variant || !product) return null;
    return {
      variant,
      product,
      onHand: (await stockForVariants(tx, [variant.id])).get(variant.id) ?? 0,
      rule: (await listReorderRules(tx, { variantId: variant.id }))[0] ?? null,
      items: await suppliersOfVariant(tx, variant.id),
      suppliers: await listSuppliers(tx, { activeOnly: true }),
      config: await reorderConfig(tx),
    };
  });
  if (!data) notFound();
  const { variant, product, onHand, rule, items, suppliers, config } = data;
  const label = variantLabel(variant.optionValues, product.options);
  const main = items.find((i) => i.preferred && i.supplierActive);
  const buyable = product.delivery === "ship" && !product.assembled && !product.isSet;

  return (
    <>
      <PageHeader title="Nachbestellen" />
      <div className="space-y-4">
        <Card className="space-y-1">
          <Link href={`/lager/${variant.id}`} className="font-medium hover:underline">
            {product.title}
          </Link>
          <p className="text-sm text-muted">
            {label ? `${label} · ` : ""}
            <span className="font-mono">{variant.sku}</span> · Bestand {onHand}
            {rule && rule.onOrder > 0 ? ` · ${rule.onOrder} bestellt` : ""}
          </p>
        </Card>
        {config.enabled ? null : (
          <Alert tone="info">
            Nachbestellen ist noch aus. Die Regel greift erst, wenn du es unter{" "}
            <Link href="/automat/nachbestellen" className="underline">
              KI Automat → Nachbestellen
            </Link>{" "}
            einschaltest.
          </Alert>
        )}
        {rule?.lastError && rule.active ? (
          <Alert tone="danger">Die letzte Prüfung ging nicht: {rule.lastError}</Alert>
        ) : null}
        {!buyable ? (
          <Alert tone="info">
            Sets, vorproduzierte Artikel und Artikel ohne Versand werden nicht eingekauft. Lege die
            Regel bei ihren Inhalten an.
          </Alert>
        ) : !write ? (
          <Card className="text-sm">
            {rule
              ? `Ab ${rule.minStock ?? "–"} Stück ${rule.quantity} bei ${rule.supplierName} bestellen · ${REORDER_MODE_LABELS[rule.mode]}`
              : "Keine Regel."}
          </Card>
        ) : suppliers.length === 0 ? (
          <Alert tone="info">
            Du hast noch keinen Lieferanten.{" "}
            <Link href="/einkauf/lieferanten/neu" className="underline">
              Lieferant anlegen
            </Link>
          </Alert>
        ) : (
          <Card>
            <RuleForm
              variantId={variant.id}
              suppliers={suppliers.map(({ id, name, email }) => ({ id, name, email }))}
              values={{
                supplierId:
                  (rule?.supplierActive ? rule.supplierId : undefined) ?? main?.supplierId ?? "",
                minStock: variant.minStock?.toString() ?? "",
                quantity:
                  rule?.quantity.toString() ??
                  (main && main.minQuantity > 1 ? main.minQuantity.toString() : ""),
                email: rule?.email ?? "",
                mode: rule?.mode ?? "approval",
                active: rule?.active ?? true,
              }}
            />
          </Card>
        )}
        {rule && write ? (
          <form action={deleteReorderRuleAction}>
            <input type="hidden" name="id" value={rule.id} />
            <ConfirmButton variant="secondary" question="Regel löschen? Der Mindestbestand bleibt.">
              Regel löschen
            </ConfirmButton>
          </form>
        ) : null}
      </div>
    </>
  );
}
