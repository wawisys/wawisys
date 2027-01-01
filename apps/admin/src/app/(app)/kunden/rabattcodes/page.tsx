import type { Metadata } from "next";
import Link from "next/link";
import { Plus } from "lucide-react";
import { formatPrice, listDiscountCodes, withTenant } from "@wawisys/db";
import { Badge, buttonClass, Card } from "@wawisys/ui";
import { PageHeader } from "@/components/page-header";
import { SectionTabs } from "@/components/section-tabs";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/session";
import { toggleDiscountCodeAction } from "./actions";
import { codeConditions, codeState } from "./labels";
import { DiscountTabs } from "./tabs";

export const metadata: Metadata = { title: "Rabattcodes" };

export default async function DiscountCodesPage() {
  const context = await requirePermission("discounts:write");
  const { tenant } = context;
  const codes = await withTenant(db, tenant.tenantId, (tx) => listDiscountCodes(tx));

  return (
    <>
      <SectionTabs section="kunden" current="rabattcodes" />
      <PageHeader title="Rabattcodes">
        <Link href="/kunden/rabattcodes/neu" className={buttonClass("primary")}>
          <Plus aria-hidden className="size-4" />
          Neuer Code
        </Link>
      </PageHeader>
      <DiscountTabs context={context} current="codes" />
      <p className="mb-4 text-sm text-muted">
        Kunden geben den Code im Warenkorb oder in der Kasse ein. Als Link für Newsletter und Social
        Media: Adresse deines Shops mit <span className="font-mono">?rabatt=CODE</span> am Ende, z.
        B. <span className="font-mono">/?rabatt=WILLKOMMEN10</span>.
      </p>

      {codes.length === 0 ? (
        <Card className="space-y-2 text-center">
          <p className="font-medium">Noch keine Rabattcodes</p>
          <p className="text-sm text-muted">
            Prozent, fester Betrag oder Gratisversand – mit Mindestwert, Zeitraum und Grenzen.
          </p>
        </Card>
      ) : (
        <Card className="p-0">
          <ul className="divide-y divide-border">
            {codes.map((c) => {
              const state = codeState(c);
              return (
                <li key={c.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <Link
                        href={`/kunden/rabattcodes/${c.id}`}
                        className="inline-flex min-h-11 items-center font-mono font-semibold hover:underline"
                      >
                        {c.code}
                      </Link>
                      <Badge tone={state.tone}>{state.label}</Badge>
                    </div>
                    <p className="text-sm text-muted">{codeConditions(c)}</p>
                  </div>
                  <div className="text-right text-sm tabular-nums">
                    <p>
                      {c.redemptions}
                      {c.usageLimit ? ` / ${c.usageLimit}` : ""}× eingelöst
                    </p>
                    {c.saved > 0 ? (
                      <p className="text-muted">{formatPrice(c.saved)} Rabatt</p>
                    ) : null}
                  </div>
                  <form action={toggleDiscountCodeAction}>
                    <input type="hidden" name="id" value={c.id} />
                    <input type="hidden" name="active" value={c.active ? "0" : "1"} />
                    <button
                      type="submit"
                      className={buttonClass(c.active ? "secondary" : "primary")}
                    >
                      {c.active ? "Pausieren" : "Aktivieren"}
                    </button>
                  </form>
                </li>
              );
            })}
          </ul>
        </Card>
      )}
    </>
  );
}
