import Link from "next/link";
import { Search } from "lucide-react";
import { SEARCH_MAX_LENGTH } from "@wawisys/db/storefront-search";

/** Suchfeld als normales Formular (GET) – funktioniert auch ohne JavaScript */
export function SearchForm({
  action,
  q,
  autoFocus = false,
  className = "flex",
}: {
  action: string;
  q?: string;
  autoFocus?: boolean;
  className?: string;
}) {
  return (
    <form
      action={action}
      role="search"
      className={`min-h-11 items-center rounded-button border border-border bg-surface text-text ${className}`}
    >
      <input
        type="search"
        name="q"
        defaultValue={q}
        maxLength={SEARCH_MAX_LENGTH}
        required
        autoFocus={autoFocus}
        placeholder="Suchen"
        aria-label="Artikel suchen"
        className="min-h-11 min-w-0 flex-1 bg-transparent pl-3 text-base lg:text-sm"
      />
      <button
        type="submit"
        aria-label="Suche starten"
        className="inline-flex size-11 shrink-0 items-center justify-center"
      >
        <Search aria-hidden className="size-5" />
      </button>
    </form>
  );
}

/** Lupe in der Kopfzeile auf schmalen Bildschirmen */
export function SearchLink({ href, className = "" }: { href: string; className?: string }) {
  return (
    <Link
      href={href}
      prefetch={false}
      aria-label="Suche"
      className={`inline-flex size-11 items-center justify-center ${className}`}
    >
      <Search aria-hidden className="size-5" />
    </Link>
  );
}
