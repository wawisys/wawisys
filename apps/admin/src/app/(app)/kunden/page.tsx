import type { Metadata } from "next";
import Link from "next/link";
import { Download, Percent, Plus, Search, Users } from "lucide-react";
import {
  listCustomers,
  withTenant,
  subscriptionStatusByCustomer,
  type SubscriptionStatus,
} from "@wawisys/db";
import { buttonClass, Card, Input, Badge } from "@wawisys/ui";
import { PageHeader } from "@/components/page-header";
import { SectionTabs } from "@/components/section-tabs";
import { SUBSCRIPTION_STATUS } from "../abos/labels";
import { db } from "@/lib/db";
import { allowed, requirePermission } from "@/lib/session";

export const metadata: Metadata = { title: "Kunden" };

function displayName(c: {
  firstName: string;
  lastName: string;
  company: string | null;
  email: string | null;
}) {
  return [c.firstName, c.lastName].filter(Boolean).join(" ") || c.company || c.email || "–";
}

/** Kennzeichen „Abo“ mit dem besten Status des Kunden (Sprint S5) und „Mitglied“ (S8) */
function AboBadge({ status, member }: { status: SubscriptionStatus | undefined; member: boolean }) {
  const s = status ? SUBSCRIPTION_STATUS[status]! : null;
  return (
    <>
      {s ? <Badge tone={s.tone}>Abo {s.label.toLowerCase()}</Badge> : null}
      {member ? <Badge tone="brand">Mitglied</Badge> : null}
    </>
  );
}

export default async function CustomersPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; mitglieder?: string }>;
}) {
  const context = await requirePermission("customers:read");
  const { tenant } = context;
  const { q, mitglieder } = await searchParams;
  const members = mitglieder === "1";
  const mayAbos = allowed(context, "subscriptions:read");
  const { customers, abos } = await withTenant(db, tenant.tenantId, async (tx) => {
    const customers = await listCustomers(tx, q, 200, 0, { members });
    return {
      customers,
      // Abo-Status je Kunde (Sprint S5) – nur, wer Abos sehen darf
      abos: mayAbos
        ? await subscriptionStatusByCustomer(
            tx,
            customers.map((c) => c.id),
          )
        : new Map(),
    };
  });

  return (
    <>
      <SectionTabs section="kunden" current="kunden" />
      <PageHeader title="Kunden">
        <div className="flex flex-wrap gap-2">
          <Link href="/kunden/gruppen" className={buttonClass("secondary")}>
            <Users aria-hidden className="size-4" />
            Kundengruppen
          </Link>
          {allowed(context, "discounts:write") ? (
            <Link href="/kunden/rabattcodes" className={buttonClass("secondary")}>
              <Percent aria-hidden className="size-4" />
              Rabattcodes
            </Link>
          ) : null}
          {allowed(context, "customers:export") ? (
            <a href="/kunden/export" className={buttonClass("secondary")} download>
              <Download aria-hidden className="size-4" />
              Export
            </a>
          ) : null}
          <Link href="/kunden/neu" className={buttonClass("primary")}>
            <Plus aria-hidden className="size-4" />
            Neuer Kunde
          </Link>
        </div>
      </PageHeader>

      <form className="mb-4 flex gap-2" role="search">
        <div className="relative flex-1">
          <Search
            aria-hidden
            className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted"
          />
          <Input
            name="q"
            type="search"
            defaultValue={q}
            placeholder="Name, Firma, E-Mail oder Kundennummer"
            aria-label="Kunden suchen"
            className="pl-9"
          />
        </div>
        {members ? <input type="hidden" name="mitglieder" value="1" /> : null}
        <button type="submit" className={buttonClass("secondary")}>
          Suchen
        </button>
      </form>
      <div className="mb-4 flex gap-2">
        <Link
          href={q ? `/kunden?q=${encodeURIComponent(q)}` : "/kunden"}
          aria-current={members ? undefined : "page"}
          className={buttonClass(members ? "secondary" : "primary")}
        >
          Alle
        </Link>
        <Link
          href={`/kunden?mitglieder=1${q ? `&q=${encodeURIComponent(q)}` : ""}`}
          aria-current={members ? "page" : undefined}
          className={buttonClass(members ? "primary" : "secondary")}
        >
          Mitglieder
        </Link>
      </div>

      {customers.length === 0 ? (
        <Card className="text-center">
          <p className="text-muted">
            {members
              ? "Keine Mitglieder – Mitglied ist, wer ein Abo mit einem Mitglieds-Plan hat."
              : q
                ? "Keine Kunden für diese Suche."
                : "Noch keine Kunden. Ab dem Shop-Start entstehen sie automatisch aus Bestellungen."}
          </p>
          {q || members ? null : (
            <Link href="/kunden/neu" className={buttonClass("primary", "mt-4")}>
              Kunden anlegen
            </Link>
          )}
        </Card>
      ) : (
        <>
          <ul className="space-y-2 md:hidden">
            {customers.map((c) => (
              <li key={c.id}>
                <Link href={`/kunden/${c.id}`} className="block">
                  <Card className="space-y-1 p-4">
                    <div className="flex items-baseline justify-between gap-3">
                      <p className="flex min-w-0 items-center gap-2 font-medium">
                        <span className="truncate">{displayName(c)}</span>
                        <AboBadge status={abos.get(c.id)} member={c.member} />
                      </p>
                      <span className="font-mono text-sm text-muted">{c.number}</span>
                    </div>
                    <p className="truncate text-sm text-muted">
                      {[
                        c.company && displayName(c) !== c.company ? c.company : null,
                        c.email,
                        c.billingAddress?.city,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </p>
                  </Card>
                </Link>
              </li>
            ))}
          </ul>
          <Card className="hidden overflow-hidden p-0 md:block md:p-0">
            <table className="w-full text-sm">
              <thead className="bg-surface-2 text-left text-muted">
                <tr>
                  <th className="px-4 py-2 font-medium">Nr.</th>
                  <th className="px-4 py-2 font-medium">Name</th>
                  <th className="px-4 py-2 font-medium">Firma</th>
                  <th className="px-4 py-2 font-medium">E-Mail</th>
                  <th className="px-4 py-2 font-medium">Ort</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {customers.map((c) => (
                  <tr key={c.id} className="hover:bg-surface-2">
                    <td className="px-4 py-3 font-mono text-muted">{c.number}</td>
                    <td className="px-4 py-3">
                      <span className="flex items-center gap-2">
                        <Link href={`/kunden/${c.id}`} className="font-medium hover:underline">
                          {displayName(c)}
                        </Link>
                        <AboBadge status={abos.get(c.id)} member={c.member} />
                      </span>
                    </td>
                    <td className="px-4 py-3 text-muted">{c.company ?? "–"}</td>
                    <td className="px-4 py-3">{c.email ?? "–"}</td>
                    <td className="px-4 py-3 text-muted">
                      {c.billingAddress
                        ? `${c.billingAddress.postalCode} ${c.billingAddress.city}`
                        : "–"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
          {customers.length >= 200 ? (
            <p className="mt-2 text-sm text-muted">Die neuesten 200 – für ältere bitte suchen.</p>
          ) : null}
        </>
      )}
    </>
  );
}
