import type { ButtonHTMLAttributes } from "react";
import { cn } from "../cn";

/*
 * In der Verwaltung sind Buttons grün (`primary`). Hell (`secondary`) bleiben nur nicht gewählte
 * Filter, Abbrechen und alles, was löscht, trennt oder ausschaltet.
 */
const VARIANTS = {
  primary: "bg-brand text-brand-contrast hover:opacity-90",
  secondary: "border border-border bg-surface text-text hover:bg-bg",
  ghost: "text-text hover:bg-bg",
  danger: "bg-danger text-brand-contrast hover:opacity-90",
  info: "bg-info text-brand-contrast hover:opacity-90",
} as const;

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: keyof typeof VARIANTS;
}

/** Mindesthöhe 44 px (Touch-Ziel), volle Breite auf dem Handy über `className`. */
export function buttonClass(variant: keyof typeof VARIANTS = "primary", className?: string) {
  return cn(
    "inline-flex min-h-11 items-center justify-center gap-2 rounded-control px-4 text-sm font-medium transition disabled:pointer-events-none disabled:opacity-50",
    VARIANTS[variant],
    className,
  );
}

export function Button({ variant = "primary", className, type = "button", ...props }: ButtonProps) {
  return <button type={type} className={buttonClass(variant, className)} {...props} />;
}
