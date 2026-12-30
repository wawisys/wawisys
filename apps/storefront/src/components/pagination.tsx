import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { pageCount, pageHref, pageList } from "@/lib/paging";

const BOX = "inline-flex min-h-11 min-w-11 items-center justify-center rounded-button px-2 text-sm";

/** Seiten einer Artikelliste; bei nur einer Seite nichts */
export function Pagination({
  path,
  params,
  page,
  total,
  size,
  anchor = "",
}: {
  path: string;
  params: Record<string, string | string[] | undefined>;
  page: number;
  total: number;
  /** Artikel je Seite (Standard PAGE_SIZE) */
  size?: number;
  /** Sprungmarke der Liste, z. B. #artikel – wenn über ihr noch anderes steht */
  anchor?: string;
}) {
  const pages = pageCount(total, size);
  if (pages === 1) return null;
  const href = (n: number) => pageHref(path, params, n) + anchor;
  return (
    <nav aria-label="Seiten" className="flex flex-wrap items-center justify-center pt-4 sm:gap-1">
      {page > 1 ? (
        <Link href={href(page - 1)} rel="prev" aria-label="Vorherige Seite" className={BOX}>
          <ChevronLeft aria-hidden className="size-5" />
        </Link>
      ) : null}
      {pageList(page, pages).map((n, i) =>
        n === null ? (
          <span key={`luecke-${i}`} aria-hidden className="px-0.5 text-muted">
            …
          </span>
        ) : (
          <Link
            key={n}
            href={href(n)}
            prefetch={false}
            aria-label={`Seite ${n}`}
            aria-current={n === page ? "page" : undefined}
            className={`${BOX} border tabular-nums ${n === page ? "border-brand bg-brand text-brand-contrast" : "border-border hover:border-brand"}`}
          >
            {n}
          </Link>
        ),
      )}
      {page < pages ? (
        <Link href={href(page + 1)} rel="next" aria-label="Nächste Seite" className={BOX}>
          <ChevronRight aria-hidden className="size-5" />
        </Link>
      ) : null}
    </nav>
  );
}
