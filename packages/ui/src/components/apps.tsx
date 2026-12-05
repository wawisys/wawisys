import type { ElementType, ReactNode } from "react";
import { cn } from "../cn";
import { Badge, type BadgeTone } from "./badge";

/*
 * Bausteine des App-Marktplatzes (öffentlich in apps/web, im Backend in apps/admin). Ohne
 * Wissen über den Katalog – die Daten kommen als Props.
 */

const ICON_TONES = {
  brand: "bg-brand-soft text-brand-text",
  info: "bg-info/14 text-info-text",
  warning: "bg-warning/25 text-warning-text",
  danger: "bg-danger/12 text-danger",
  neutral: "border border-border bg-surface-2 text-text",
} as const;

export type AppIconTone = keyof typeof ICON_TONES;

export function AppIcon({
  label,
  tone,
  size = "md",
}: {
  label: string;
  tone: AppIconTone;
  size?: "md" | "lg";
}) {
  return (
    <span
      aria-hidden
      className={cn(
        "grid flex-none place-items-center font-bold",
        size === "lg" ? "size-16 rounded-2xl text-xl" : "size-10 rounded-[10px] text-sm",
        ICON_TONES[tone],
      )}
    >
      {label}
    </span>
  );
}

const STATUS: Record<string, { label: string; tone: BadgeTone }> = {
  installed: { label: "Installiert", tone: "brand" },
  live: { label: "Verfügbar", tone: "neutral" },
  builtin: { label: "Eingebaut", tone: "info" },
  soon: { label: "Bald", tone: "warning" },
};

export function AppStatusBadge({ status }: { status: "installed" | "live" | "builtin" | "soon" }) {
  const { label, tone } = STATUS[status]!;
  return <Badge tone={tone}>{label}</Badge>;
}

export function AppCard({
  href,
  icon,
  name,
  meta,
  short,
  status,
  price,
  linkAs: Link = "a",
}: {
  href: string;
  icon: ReactNode;
  name: string;
  meta: string;
  short: string;
  status: ReactNode;
  price: string;
  /** z. B. next/link; ohne Angabe ein normales <a> */
  linkAs?: ElementType;
}) {
  return (
    <Link
      href={href}
      className="flex h-full flex-col gap-3 rounded-card border border-border bg-surface p-4 transition hover:border-muted"
    >
      <span className="flex items-center gap-3">
        {icon}
        <span className="min-w-0">
          <b className="block font-semibold">{name}</b>
          <small className="block text-xs text-muted">{meta}</small>
        </span>
      </span>
      <span className="flex-1 text-sm text-muted">{short}</span>
      <span className="flex items-center justify-between gap-2">
        {status}
        <span className="text-sm font-medium">{price}</span>
      </span>
    </Link>
  );
}

export function PermissionList({
  items,
  empty = "Keine zusätzlichen Rechte.",
}: {
  items: { label: string; scope: string; access: "lesen" | "schreiben" }[];
  empty?: string;
}) {
  if (items.length === 0) return <p className="text-sm text-muted">{empty}</p>;
  return (
    <ul className="divide-y divide-border">
      {items.map((item) => (
        <li key={item.scope} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2.5 text-sm">
          <span className="flex-1">{item.label}</span>
          <Badge tone={item.access === "lesen" ? "neutral" : "warning"}>{item.access}</Badge>
          <code className="w-full font-mono text-xs text-muted sm:w-auto">{item.scope}</code>
        </li>
      ))}
    </ul>
  );
}

/** Kategorie-Chips mit Anzahl; aria-pressed zeigt die aktive (Client-Komponente setzt onSelect) */
export function CategoryChips<K extends string>({
  items,
  active,
  onSelect,
}: {
  items: { key: K; label: string; count: number }[];
  active: K;
  onSelect: (key: K) => void;
}) {
  return (
    <div role="group" aria-label="Kategorien" className="flex flex-wrap gap-2">
      {items.map((item) => (
        <button
          key={item.key}
          type="button"
          aria-pressed={item.key === active}
          onClick={() => onSelect(item.key)}
          className={cn(
            "inline-flex min-h-11 items-center gap-2 rounded-full border px-4 text-sm font-medium",
            item.key === active
              ? "border-brand bg-brand text-brand-contrast"
              : "border-border bg-surface text-text hover:border-muted",
          )}
        >
          {item.label}
          <span className={cn("text-xs", item.key === active ? "" : "text-muted")}>
            {item.count}
          </span>
        </button>
      ))}
    </div>
  );
}
