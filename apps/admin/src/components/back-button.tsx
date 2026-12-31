"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { cn } from "@wawisys/ui";
import { backTarget } from "@/lib/back-link";

/** Grüner „Zurück“-Knopf ab der zweiten Menüebene (Ziel: lib/back-link.ts) */
export function BackButton() {
  const target = backTarget(usePathname());
  if (!target) return null;
  return (
    <Link
      href={target.href}
      className={cn(
        "mb-4 inline-flex min-h-11 items-center gap-2 rounded-control bg-brand px-4 text-sm font-semibold text-brand-contrast shadow-sm hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus",
        target.mobileOnly && "md:hidden",
      )}
    >
      <ArrowLeft aria-hidden className="size-4" />
      Zurück
    </Link>
  );
}
