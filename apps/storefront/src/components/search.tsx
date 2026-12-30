import Link from "next/link";
import { Search } from "lucide-react";

export { SearchForm } from "./search-form";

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
