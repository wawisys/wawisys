import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  checkSeo,
  effectiveDescription,
  effectiveTitle,
  entryKey,
  primaryDomain,
  SEO_CHECKS,
  SEO_KIND_LABELS,
  SEO_KIND_SLUGS,
  seoOverview,
  withTenant,
  type SeoKind,
} from "@wawisys/db";
import { Badge, Card } from "@wawisys/ui";
import { PageHeader } from "@/components/page-header";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/session";
import { shopUrl } from "@/lib/urls";
import { fixHref, sourceHref } from "../../links";
import { SeoForm } from "../../seo-form";

export const metadata: Metadata = { title: "SEO bearbeiten" };

type Props = { params: Promise<{ art: string; id: string }> };

export default async function SeoEditPage({ params }: Props) {
  const { tenant } = await requirePermission("shop:design");
  const { art, id } = await params;
  const kind = (Object.keys(SEO_KIND_SLUGS) as SeoKind[]).find((k) => SEO_KIND_SLUGS[k] === art);
  if (!kind) notFound();
  const data = await withTenant(db, tenant.tenantId, async (tx) => {
    const overview = await seoOverview(tx);
    return overview ? { overview, domain: await primaryDomain(tx, overview.shopId) } : null;
  });
  const entry = data?.overview.entries.find((e) => e.kind === kind && e.id === id);
  if (!data || !entry) notFound();
  const { overview } = data;
  const home = overview.entries[0]!;
  const homeDescription = effectiveDescription(home, "").text;
  const auto = effectiveDescription(
    { ...entry, seoDescription: "" },
    entry.kind === "home" ? "" : homeDescription,
  );
  const origin = data.domain ? `https://${data.domain}` : shopUrl(overview.shopSlug);
  const url = `${origin}${entry.path === "/" ? "" : entry.path}`
    .replace(/^https?:\/\//, "")
    .split("/")
    .join(" › ");
  const findings = checkSeo(overview.entries, overview.shopName).filter(
    (f) => f.entry === entryKey(entry),
  );
  const source = sourceHref(entry);

  return (
    <>
      <PageHeader title={entry.kind === "home" ? "Startseite" : entry.name} />
      <div className="space-y-4">
        <p className="text-sm text-muted">
          {SEO_KIND_LABELS[entry.kind]} · {entry.path} ·{" "}
          <Link href={source.href} className="font-medium text-brand underline">
            {source.label}
          </Link>
        </p>
        {entry.noindex ? (
          <Card>
            <p className="text-sm">
              Diese Seite ist nicht in Suchmaschinen ({entry.noindex}). Titel und Beschreibung
              gelten trotzdem, etwa beim Teilen.
            </p>
          </Card>
        ) : null}
        {findings.length > 0 ? (
          <Card className="space-y-2">
            <h2 className="font-medium">Befunde</h2>
            <ul className="space-y-2">
              {findings.map((f) => {
                const check = SEO_CHECKS[f.check];
                const fix = fixHref(f.check, entry);
                return (
                  <li key={f.check} className="flex flex-wrap items-center gap-2 text-sm">
                    <Badge
                      tone={
                        check.level === "error"
                          ? "danger"
                          : check.level === "warning"
                            ? "warning"
                            : "info"
                      }
                    >
                      {check.title}
                    </Badge>
                    <span className="text-muted">
                      {f.detail ? `${f.detail} – ` : ""}
                      {check.hint}
                    </span>
                    {fix && fix.href.split("#")[0] !== `/seo/${art}/${id}` ? (
                      <Link href={fix.href} className="font-medium text-brand underline">
                        {fix.label}
                      </Link>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          </Card>
        ) : null}
        <SeoForm
          kind={entry.kind}
          id={entry.id}
          url={url}
          autoTitle={effectiveTitle({ ...entry, seoTitle: "" }, overview.shopName)}
          autoDescription={auto.text}
          h1={entry.kind === "home" ? null : entry.name}
          path={entry.kind === "home" ? null : entry.path}
          text={entry.text}
          initial={{
            seoTitle: entry.seoTitle,
            seoDescription: entry.seoDescription,
            seoKeyword: entry.seoKeyword,
            faq: entry.faq,
          }}
        />
      </div>
    </>
  );
}
