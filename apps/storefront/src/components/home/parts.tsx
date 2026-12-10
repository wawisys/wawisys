import Link from "next/link";
import type { CSSProperties, ReactNode } from "react";
import { readableOn } from "@wawisys/db";

/*
 * Kleine Bausteine der Abschnitte aus Phase W (W4): Überschrift, Badge, Knopf, Farbfläche. Alle
 * lesen Design-Tokens; eine Farbe aus den Einstellungen bekommt die passende Schriftfarbe.
 */

export function SectionTitle({
  children,
  center = false,
}: {
  children: ReactNode;
  center?: boolean;
}) {
  return (
    <h2
      data-wws="abschnitt-titel"
      className={`font-display text-2xl font-semibold tracking-tight ${center ? "text-center" : ""}`}
    >
      {children}
    </h2>
  );
}

/** Badge: kurzer Aufkleber in der Hauptfarbe; auf farbiger Fläche hell (inverted) */
export function Badge({
  text,
  inverted = false,
  className = "",
}: {
  text: string;
  inverted?: boolean;
  className?: string;
}) {
  if (!text.trim()) return null;
  return (
    <span
      data-wws="badge"
      className={`inline-flex w-fit items-center rounded-full px-3 py-1 text-xs font-semibold uppercase tracking-wide ${inverted ? "bg-surface text-text" : "bg-brand text-brand-contrast"} ${className}`}
    >
      {text}
    </span>
  );
}

/** Knopf wie im Banner; ohne Ziel oder Text kein Knopf */
export function CtaLink({ href, label }: { href: string | null; label: string }) {
  if (!href || !label.trim()) return null;
  return (
    <Link
      href={href}
      className="shop-button inline-flex min-h-12 w-fit items-center rounded-button px-6 font-medium hover:opacity-90"
    >
      {label}
    </Link>
  );
}

/** Fläche in der gewählten Farbe (Schrift passend), sonst in der Fallback-Fläche */
export function surface(colorValue: string | null, fallback: "brand" | "surface"): CSSProperties {
  if (colorValue) return { background: colorValue, color: readableOn(colorValue) };
  return fallback === "brand"
    ? { background: "var(--color-brand)", color: "var(--color-brand-contrast)" }
    : { background: "var(--shop-surface)", color: "var(--shop-on-surface)" };
}
