import Link from "next/link";
import { cn } from "@wawisys/ui";

/**
 * Handy: „Bestellungen | Abos“ als Reiter oben – in der Leiste unten ist für „Abos“ kein Platz.
 * Am Rechner steht „Abos“ in der Seitenleiste; die Reiter sind dort ausgeblendet.
 */
export function OrdersTabs({ current }: { current: "orders" | "subscriptions" }) {
  const tabs = [
    ["orders", "/bestellungen", "Bestellungen"],
    ["subscriptions", "/abos", "Abos"],
  ] as const;
  return (
    <nav aria-label="Bestellungen oder Abos" className="mb-4 md:hidden">
      <ul className="grid grid-cols-2 rounded-control border border-border bg-surface p-1">
        {tabs.map(([key, href, label]) => (
          <li key={key}>
            <Link
              href={href}
              aria-current={current === key ? "page" : undefined}
              className={cn(
                "flex min-h-11 items-center justify-center rounded-control text-sm",
                current === key ? "bg-brand-soft font-medium text-brand" : "text-muted",
              )}
            >
              {label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
