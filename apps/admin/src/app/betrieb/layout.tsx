import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { requireOperator } from "@/lib/operator";

export const metadata: Metadata = { title: "Betrieb", robots: { index: false } };

const LINKS = [
  { href: "/betrieb", label: "Firmen" },
  { href: "/betrieb/personen", label: "Personen" },
  { href: "/betrieb/protokoll", label: "Protokoll" },
];

/** Betreiber-Bereich (Sprint B): eigenes, schlichtes Layout ohne Firmen-Navigation */
export default async function OperatorLayout({ children }: { children: ReactNode }) {
  await requireOperator();
  return (
    <div className="min-h-dvh bg-bg">
      <header className="border-b border-border bg-surface">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-4 px-4 py-1">
          <p className="font-semibold">wawisys · Betrieb</p>
          <nav className="order-last -mx-3 flex w-full gap-1 overflow-x-auto text-sm sm:order-none sm:mx-0 sm:w-auto sm:flex-1">
            {LINKS.map((l) => (
              <Link
                key={l.href}
                href={l.href}
                className="inline-flex min-h-11 shrink-0 items-center rounded-control px-3 hover:bg-bg"
              >
                {l.label}
              </Link>
            ))}
          </nav>
          <Link
            href="/"
            className="ml-auto inline-flex min-h-11 items-center text-sm text-brand underline underline-offset-2"
          >
            Zur App
          </Link>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-4 py-6">{children}</main>
    </div>
  );
}
