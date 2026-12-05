import type { Metadata } from "next";
import {
  domainRecords,
  listDomains,
  schema,
  UNVERIFIED_DOMAIN_HOURS,
  withTenant,
  type Domain,
} from "@wawisys/db";
import { Badge, Button, Card, type BadgeTone } from "@wawisys/ui";
import { ConfirmButton } from "@/components/confirm-button";
import { PageHeader } from "@/components/page-header";
import { mittwaldTxt } from "@/lib/custom-domains";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { requirePermission } from "@/lib/session";
import { shopUrl } from "@/lib/urls";
import { checkNowAction, deleteDomainAction, setPrimaryAction } from "./actions";
import { AddDomainForm } from "./add-form";

export const metadata: Metadata = { title: "Domains" };

function status(d: Domain): { label: string; tone: BadgeTone } {
  if (d.sslStatus === "active") return { label: "Live", tone: "brand" };
  if (d.dnsStatus === "failed" || d.sslStatus === "failed")
    return { label: "Abgebrochen", tone: "danger" };
  if (d.dnsStatus === "verified") return { label: "Zertifikat folgt", tone: "info" };
  return { label: "Wartet auf DNS", tone: "warning" };
}

function when(date: Date | null) {
  return date
    ? date.toLocaleString("de-DE", {
        dateStyle: "short",
        timeStyle: "short",
        timeZone: "Europe/Berlin",
      })
    : "noch nicht";
}

export default async function DomainsPage() {
  const { tenant } = await requirePermission("domains:write");
  const { list, shop } = await withTenant(db, tenant.tenantId, async (tx) => ({
    list: await listDomains(tx),
    shop: (await tx.select().from(schema.shops))[0],
  }));
  const subdomain = shop ? shopUrl(shop.slug).replace(/^https?:\/\//, "") : "";
  const primary = list.find((d) => d.isPrimary && d.sslStatus === "active");

  return (
    <>
      <PageHeader title="Domains" />
      <div className="space-y-6">
        <Card className="space-y-2">
          <p className="text-sm text-muted">Dein Shop ist immer erreichbar unter</p>
          <p className="font-mono">{subdomain}</p>
          <p className="text-sm text-muted">
            {primary
              ? `Besucher dieser Adresse und aller weiteren Domains werden dauerhaft zu ${primary.hostname} weitergeleitet.`
              : "Mit einer eigenen Domain wird sie zur Hauptadresse; diese hier leitet dann dorthin weiter."}
          </p>
        </Card>

        {list.map((d) => {
          const s = status(d);
          return (
            <Card key={d.id} className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-mono font-medium">{d.hostname}</h2>
                <div className="flex gap-1">
                  {d.isPrimary ? <Badge tone="neutral">Hauptadresse</Badge> : null}
                  <Badge tone={s.tone}>{s.label}</Badge>
                </div>
              </div>

              {d.sslStatus !== "active" ? (
                <>
                  <p className="text-sm">
                    Trage bei deinem Domain-Anbieter diese drei Einträge ein. Wir prüfen alle 5
                    Minuten; nach der letzten Änderung dauert es meist 15 Minuten bis zu einigen
                    Stunden.
                  </p>
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead className="text-left text-muted">
                        <tr>
                          <th className="py-1 pr-3 font-medium">Typ</th>
                          <th className="py-1 pr-3 font-medium">Name</th>
                          <th className="py-1 font-medium">Wert</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border align-top">
                        {domainRecords(
                          d.hostname,
                          d.verifyToken,
                          env.SHOP_INGRESS_IP,
                          env.SELF_HOSTED ? null : mittwaldTxt(),
                        ).map((r) => (
                          <tr key={`${r.type}-${r.name}`}>
                            <td className="py-2 pr-3 font-mono">{r.type}</td>
                            <td className="break-all py-2 pr-3 font-mono">{r.name}</td>
                            <td className="py-2">
                              <span className="block break-all font-mono">{r.value}</span>
                              <span className="text-xs text-muted">{r.purpose}</span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <p className="text-xs text-muted">
                    Keinen CNAME verwenden: Neben einem CNAME darf am selben Namen kein TXT stehen.
                    Ein vorhandener AAAA-Eintrag (IPv6) für diesen Namen muss weg, sonst landen
                    manche Besucher woanders. Bei manchen Anbietern heißt der Name nur „shop“ statt
                    „shop.deine-firma.de“.
                  </p>
                  {!d.verifiedAt ? (
                    <p className="text-xs text-muted">
                      Ohne Nachweis wird der Eintrag nach {UNVERIFIED_DOMAIN_HOURS} Stunden
                      entfernt, damit niemand eine fremde Domain blockiert. Du kannst ihn danach
                      jederzeit neu anlegen.
                    </p>
                  ) : null}
                </>
              ) : null}

              <p className="text-sm text-muted">
                Zuletzt geprüft: {when(d.checkedAt)}
                {d.lastError
                  ? ` – ${d.lastError}`
                  : d.sslStatus === "active"
                    ? " – alles in Ordnung."
                    : ""}
              </p>

              <div className="flex flex-wrap gap-2">
                {d.sslStatus !== "active" ? (
                  <form action={checkNowAction}>
                    <input type="hidden" name="id" value={d.id} />
                    <Button type="submit" variant="secondary">
                      Jetzt prüfen
                    </Button>
                  </form>
                ) : null}
                {d.sslStatus === "active" && !d.isPrimary ? (
                  <form action={setPrimaryAction}>
                    <input type="hidden" name="id" value={d.id} />
                    <Button type="submit" variant="secondary">
                      Als Hauptadresse
                    </Button>
                  </form>
                ) : null}
                {d.isPrimary ? (
                  <form action={setPrimaryAction}>
                    <input type="hidden" name="id" value="none" />
                    <Button type="submit" variant="secondary">
                      Weiterleitung aufheben
                    </Button>
                  </form>
                ) : null}
                <form action={deleteDomainAction}>
                  <input type="hidden" name="id" value={d.id} />
                  <ConfirmButton
                    variant="secondary"
                    question={`${d.hostname} entfernen? Der Shop ist dann nur noch unter ${subdomain} erreichbar.`}
                  >
                    Entfernen
                  </ConfirmButton>
                </form>
              </div>
            </Card>
          );
        })}

        <Card className="space-y-3">
          <h2 className="font-medium">
            {list.length ? "Weitere Domain verbinden" : "Eigene Domain verbinden"}
          </h2>
          <AddDomainForm />
        </Card>
      </div>
    </>
  );
}
