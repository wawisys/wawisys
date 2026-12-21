import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ARCHIVE_KIND_LABELS, getArchivedDocument, withTenant, type Address } from "@wawisys/db";
import { formatPrice } from "@wawisys/db/catalog";
import { Badge, buttonClass, Card } from "@wawisys/ui";
import { PageHeader } from "@/components/page-header";
import { ARCHIVE_SOURCES, formatDay } from "@/lib/archive-format";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/session";

export const metadata: Metadata = { title: "Archiv – Beleg" };

function AddressBlock({ title, address }: { title: string; address: Address | null }) {
  if (!address) return null;
  return (
    <div className="space-y-1 text-sm">
      <h3 className="font-medium">{title}</h3>
      <p className="whitespace-pre-line text-muted">
        {[
          address.company,
          address.name,
          address.street,
          address.street2,
          `${address.postalCode} ${address.city}`.trim(),
          address.country !== "DE" ? address.country : null,
        ]
          .filter(Boolean)
          .join("\n")}
      </p>
    </div>
  );
}

/** Beleg aus dem alten System, nur zum Lesen */
export default async function ArchivedDocumentPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { tenant } = await requirePermission("orders:read");
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const found = await withTenant(db, tenant.tenantId, (tx) => getArchivedDocument(tx, id));
  if (!found) notFound();
  const { document: d, related } = found;
  const sign = d.kind === "credit_note" ? "−" : "";

  return (
    <>
      <PageHeader title={`${ARCHIVE_KIND_LABELS[d.kind]} ${d.number}`}>
        {d.filePath ? (
          <a
            href={`/bestellungen/archiv/${d.id}/pdf`}
            target="_blank"
            rel="noreferrer"
            className={buttonClass("secondary")}
          >
            Original-PDF
          </a>
        ) : null}
      </PageHeader>
      <div className="space-y-4">
        <Card className="space-y-3">
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <Badge tone={d.kind === "credit_note" ? "warning" : "neutral"}>
              {ARCHIVE_KIND_LABELS[d.kind]}
            </Badge>
            <span>{formatDay(d.date)}</span>
            {d.status ? <span className="text-muted">· {d.status}</span> : null}
            <span className="text-muted">
              · aus {ARCHIVE_SOURCES[d.source] ?? d.source}, nur zum Nachschlagen
            </span>
          </div>
          <p className="text-sm">
            {d.name || "Ohne Namen"}
            {d.email ? <span className="text-muted"> · {d.email}</span> : null}
            {d.customerId ? (
              <>
                {" · "}
                <Link
                  href={`/kunden/${d.customerId}`}
                  className="font-medium text-brand hover:underline"
                >
                  Zum Kunden
                </Link>
              </>
            ) : null}
          </p>
          <div className="grid gap-4 sm:grid-cols-2">
            <AddressBlock title="Rechnungsadresse" address={d.billingAddress} />
            <AddressBlock title="Lieferadresse" address={d.shippingAddress} />
          </div>
          {!d.filePath ? (
            <p className="text-sm text-muted">
              Zu diesem Beleg hat das alte System keine PDF geliefert.
            </p>
          ) : null}
        </Card>

        <Card className="overflow-hidden p-0">
          <table className="w-full text-sm">
            <thead className="bg-surface-2 text-left text-muted">
              <tr>
                <th className="px-4 py-2 font-medium">Position</th>
                <th className="px-4 py-2 text-right font-medium">Menge</th>
                <th className="hidden px-4 py-2 text-right font-medium sm:table-cell">Einzeln</th>
                <th className="px-4 py-2 text-right font-medium">Summe</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {d.lines.map((line, i) => (
                <tr key={i}>
                  <td className="px-4 py-3">
                    {line.title}
                    {line.sku ? (
                      <span className="block font-mono text-xs text-muted">{line.sku}</span>
                    ) : null}
                  </td>
                  <td className="px-4 py-3 text-right tabular-nums">{line.quantity}</td>
                  <td className="hidden px-4 py-3 text-right tabular-nums sm:table-cell">
                    {formatPrice(line.unitPrice)}
                  </td>
                  <td className="px-4 py-3 text-right tabular-nums">{formatPrice(line.total)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot className="border-t border-border">
              {d.totalNet !== null ? (
                <tr>
                  <td colSpan={3} className="px-4 py-2 text-right text-muted">
                    Netto
                  </td>
                  <td className="px-4 py-2 text-right tabular-nums">
                    {sign}
                    {formatPrice(d.totalNet)}
                  </td>
                </tr>
              ) : null}
              {d.totalTax !== null ? (
                <tr>
                  <td colSpan={3} className="px-4 py-2 text-right text-muted">
                    Umsatzsteuer
                  </td>
                  <td className="px-4 py-2 text-right tabular-nums">
                    {sign}
                    {formatPrice(d.totalTax)}
                  </td>
                </tr>
              ) : null}
              <tr>
                <td colSpan={3} className="px-4 py-2 text-right font-medium">
                  Gesamt{d.currency !== "EUR" ? ` (${d.currency})` : ""}
                </td>
                <td className="px-4 py-2 text-right font-semibold tabular-nums">
                  {sign}
                  {formatPrice(d.totalGross)}
                </td>
              </tr>
            </tfoot>
          </table>
        </Card>

        {related.length > 0 ? (
          <Card className="space-y-2">
            <h2 className="font-medium">Dazu gehört</h2>
            <ul className="divide-y divide-border">
              {related.map((r) => (
                <li key={r.id}>
                  <Link
                    href={`/bestellungen/archiv/${r.id}`}
                    className="flex min-h-11 items-center justify-between gap-3 text-sm hover:underline"
                  >
                    <span>
                      {ARCHIVE_KIND_LABELS[r.kind]} <span className="font-mono">{r.number}</span> ·{" "}
                      {formatDay(r.date)}
                    </span>
                    <span className="tabular-nums">
                      {r.kind === "credit_note" ? "−" : ""}
                      {formatPrice(r.totalGross)}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </Card>
        ) : null}
      </div>
    </>
  );
}
