import Link from "next/link";
import type { Permission } from "@wawisys/db";
import { cn } from "@wawisys/ui";
import { allowed, type TenantContext } from "@/lib/session";

/* Reiter unter „Rabattcodes“ (Len, 01.01.): Codes zum Eingeben und Rabattaktionen auf Artikel */

const TABS = [
  {
    key: "codes",
    href: "/kunden/rabattcodes",
    label: "Rabattcodes",
    permission: "discounts:write",
  },
  {
    key: "aktionen",
    href: "/kunden/rabattcodes/aktionen",
    label: "Rabattaktionen",
    permission: "automations:approve",
  },
] as const satisfies readonly {
  key: string;
  href: string;
  label: string;
  permission: Permission;
}[];

export function DiscountTabs({
  context,
  current,
}: {
  context: TenantContext;
  current: (typeof TABS)[number]["key"];
}) {
  const tabs = TABS.filter((t) => allowed(context, t.permission));
  if (tabs.length < 2) return null;
  return (
    <nav aria-label="Rabatte" className="mb-4">
      <ul className="grid grid-cols-2 gap-1 rounded-control border border-border bg-surface p-1">
        {tabs.map((tab) => (
          <li key={tab.key}>
            <Link
              href={tab.href}
              aria-current={current === tab.key ? "page" : undefined}
              className={cn(
                "flex min-h-11 items-center justify-center rounded-control px-2 text-sm",
                current === tab.key ? "bg-brand-soft font-medium text-brand" : "text-muted",
              )}
            >
              {tab.label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
