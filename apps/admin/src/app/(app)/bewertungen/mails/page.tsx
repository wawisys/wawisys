import type { Metadata } from "next";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import {
  listMailTemplates,
  REVIEW_MAIL_TEMPLATES,
  withTenant,
  type ReviewMailKey,
} from "@wawisys/db";
import { Badge, Card } from "@wawisys/ui";
import { PageHeader } from "@/components/page-header";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/session";

export const metadata: Metadata = { title: "Bewertungsmails" };

export default async function ReviewMailsPage() {
  const { tenant } = await requirePermission("reviews:write");
  const custom = new Set(
    (await withTenant(db, tenant.tenantId, (tx) => listMailTemplates(tx))).map((t) => t.key),
  );
  return (
    <>
      <Link
        href="/einstellungen/bewertungen"
        className="mb-2 inline-flex min-h-11 items-center text-sm text-muted"
      >
        ← Einstellungen der Bewertungen
      </Link>
      <PageHeader title="Bewertungsmails" />
      <p className="mb-4 text-sm text-muted">
        Betreff, Überschrift und eigene Texte am Anfang und Ende. Artikelliste, Knopf und
        Abmeldelink bleiben immer drin.
      </p>
      <Card className="p-0">
        <ul className="divide-y divide-border">
          {(Object.keys(REVIEW_MAIL_TEMPLATES) as ReviewMailKey[]).map((key) => (
            <li key={key}>
              <Link
                href={`/bewertungen/mails/${key}`}
                className="flex min-h-14 items-center gap-3 px-4 py-3 hover:bg-bg"
              >
                <span className="min-w-0 flex-1">
                  <span className="block font-medium">{REVIEW_MAIL_TEMPLATES[key].label}</span>
                  <span className="block text-sm text-muted">
                    {REVIEW_MAIL_TEMPLATES[key].when}
                  </span>
                </span>
                {custom.has(key) ? <Badge tone="brand">Eigener Text</Badge> : null}
                <ChevronRight aria-hidden className="size-4 shrink-0 text-muted" />
              </Link>
            </li>
          ))}
        </ul>
      </Card>
    </>
  );
}
