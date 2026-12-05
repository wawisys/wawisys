import type { HTMLAttributes } from "react";
import { cn } from "../cn";

const TONES = {
  neutral: "border-border bg-surface-2 text-muted",
  brand: "border-transparent bg-brand-soft text-brand",
  info: "border-info/30 bg-info/10 text-info-text",
  warning: "border-warning/40 bg-warning/15 text-text",
  danger: "border-danger/30 bg-danger/10 text-danger",
} as const;

export type BadgeTone = keyof typeof TONES;

/** Statusfarben laut docs/DESIGN.md: Neu = info · Bezahlt = brand · Versendet = neutral · Storniert = danger. */
export function Badge({
  tone = "neutral",
  className,
  ...props
}: HTMLAttributes<HTMLSpanElement> & { tone?: BadgeTone }) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-medium",
        TONES[tone],
        className,
      )}
      {...props}
    />
  );
}
