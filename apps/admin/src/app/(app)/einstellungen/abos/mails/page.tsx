import type { Metadata } from "next";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { listMailTemplates, MAIL_TEMPLATES, withTenant, type MailTemplateKey } from "@wawisys/db";
import { Badge, Card } from "@wawisys/ui";
import { PageHeader } from "@/components/page-header";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/session";

export const metadata: Metadata = { title: "Abo-Mails" };

/* Mailvorlagen der Abo-Mails (Sprint S9, Schritt 2) */
export default async function MailTemplatesPage() {
  const { tenant } = await requirePermission("subscriptions:write");
  const custom = new Set(
    (await withTenant(db, tenant.tenantId, (tx) => listMailTemplates(tx))).map((t) => t.key),
  );
  return (
    <>
      <PageHeader title="Abo-Mails" />
      <div className="space-y-6">
        <p className="text-sm text-muted">
          Diese Mails verschickt dein Shop rund um die Abos. Betreff, Überschrift und einen eigenen
          Text am Anfang und am Ende kannst du anpassen – mit Platzhaltern wie {"{kunde}"} oder{" "}
          {"{datum}"}. Beträge, Termine, Positionen, die Ankündigung der Abbuchung und der Weg zum
          Kündigen bleiben immer drin. Die Eingangsbestätigung einer Kündigung bleibt unverändert.
        </p>
        <Card className="p-0 sm:p-0">
          <ul className="divide-y divide-border">
            {(Object.keys(MAIL_TEMPLATES) as MailTemplateKey[]).map((key) => (
              <li key={key}>
                <Link
                  href={`/einstellungen/abos/mails/${key}`}
                  className="flex min-h-14 items-center gap-3 px-4 py-3 hover:bg-bg"
                >
                  <span className="min-w-0 flex-1">
                    <span className="block font-medium">{MAIL_TEMPLATES[key].label}</span>
                    <span className="block text-sm text-muted">{MAIL_TEMPLATES[key].when}</span>
                  </span>
                  <Badge tone={custom.has(key) ? "brand" : "neutral"}>
                    {custom.has(key) ? "Angepasst" : "Standard"}
                  </Badge>
                  <ChevronRight aria-hidden className="size-4 shrink-0 text-muted" />
                </Link>
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </>
  );
}
