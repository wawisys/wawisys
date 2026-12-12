import type { Metadata } from "next";
import Link from "next/link";
import { ChevronRight, Plus } from "lucide-react";
import {
  getLegalPages,
  LEGAL_MIN_LENGTH,
  listContentPages,
  withTenant,
  type LegalPageKind,
} from "@wawisys/db";
import { contentPath } from "@wawisys/db/content";
import { LEGAL_PAGES } from "@wawisys/db/legal";
import { Badge, buttonClass, Card, type BadgeTone } from "@wawisys/ui";
import { PageHeader } from "@/components/page-header";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/session";

export const metadata: Metadata = { title: "Content" };

interface Row {
  key: string;
  href: string;
  title: string;
  sub: string;
  badge: { tone: BadgeTone; label: string };
}

/*
 * Content: Seiten und Blogbeiträge (Phase U, U3; eigener Bereich seit Phase N). Unter Seiten stehen
 * auch die Rechtsseiten des Shops – bearbeitet werden sie unter Rechtstexte, weil sie dort Muster,
 * Pflichtangaben und die Prüfung für den Livegang haben.
 */
export default async function ContentListPage() {
  const { tenant } = await requirePermission("shop:design");
  const { pages, legal } = await withTenant(db, tenant.tenantId, async (tx) => ({
    pages: await listContentPages(tx),
    legal: await getLegalPages(tx),
  }));

  const own = (kind: "page" | "post"): Row[] =>
    pages
      .filter((p) => p.kind === kind)
      .map((p) => ({
        key: p.id,
        href: `/inhalte/${p.id}`,
        title: p.title,
        sub: `${contentPath(kind, p.slug)}${p.source ? ` · aus ${p.source}` : ""}`,
        badge:
          p.status === "published"
            ? { tone: "brand", label: "Online" }
            : { tone: "neutral", label: "Entwurf" },
      }));

  const legalRows: Row[] = (Object.keys(LEGAL_PAGES) as (keyof typeof LEGAL_PAGES)[]).map((key) => {
    const page = LEGAL_PAGES[key];
    const written = key !== "imprint" && key !== "shipping";
    const filled = written && (legal[key as LegalPageKind] ?? "").trim().length >= LEGAL_MIN_LENGTH;
    return {
      key: `legal-${key}`,
      href: key === "shipping" ? "/einstellungen/rechtstexte" : `/einstellungen/rechtstexte#${key}`,
      title: page.title,
      sub: `/${page.path} · ${
        key === "imprint"
          ? "aus dem Firmenprofil, ergänzbar"
          : key === "shipping"
            ? "automatisch aus Versand und Zahlung"
            : "unter Rechtstexte"
      }`,
      badge:
        !written || filled
          ? { tone: "brand", label: "Online" }
          : { tone: "danger", label: "Text fehlt" },
    };
  });

  const groups = [
    {
      title: "Seiten",
      action: "Seite anlegen",
      href: "/inhalte/neu?art=seite",
      rows: [...own("page"), ...legalRows],
      hint: "Rechtsseiten stehen immer im Shop (Fußzeile 1) und lassen sich nicht löschen.",
    },
    {
      title: "Beiträge",
      action: "Beitrag erstellen",
      href: "/inhalte/neu?art=beitrag",
      rows: own("post"),
      hint: "Noch keine Blogbeiträge. Sobald einer online ist, steht „Blog“ im Shop.",
    },
  ];

  return (
    <>
      <PageHeader title="Content" />
      <div className="space-y-6">
        <p className="text-sm text-muted">
          Eigene Seiten wie „Über uns“ oder „FAQ“, die Rechtsseiten und Blogbeiträge für deinen
          Shop. Beim Umzug kommen Seiten und Beiträge aus dem alten System hierher – als Entwurf zum
          Prüfen. Wo sie im Shop verlinkt sind, legst du unter{" "}
          <Link href="/menue" className="font-medium text-brand underline">
            Menü
          </Link>{" "}
          fest.
        </p>
        {groups.map((g) => (
          <section key={g.title} className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-medium">{g.title}</h2>
              <Link href={g.href} className={buttonClass("secondary")}>
                <Plus aria-hidden className="size-4" />
                {g.action}
              </Link>
            </div>
            {g.rows.length === 0 ? (
              <p className="text-sm text-muted">{g.hint}</p>
            ) : (
              <>
                <Card className="p-0 sm:p-0">
                  <ul className="divide-y divide-border">
                    {g.rows.map((row) => (
                      <li key={row.key}>
                        <Link
                          href={row.href}
                          className="flex min-h-14 items-center gap-3 px-4 py-2 hover:bg-bg"
                        >
                          <span className="min-w-0 flex-1">
                            <span className="block truncate">{row.title}</span>
                            <span className="block truncate text-sm text-muted">{row.sub}</span>
                          </span>
                          <Badge tone={row.badge.tone}>{row.badge.label}</Badge>
                          <ChevronRight aria-hidden className="size-4 text-muted" />
                        </Link>
                      </li>
                    ))}
                  </ul>
                </Card>
                {g.title === "Seiten" ? <p className="text-sm text-muted">{g.hint}</p> : null}
              </>
            )}
          </section>
        ))}
      </div>
    </>
  );
}
