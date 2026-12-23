import Link from "next/link";
import type { Permission } from "@wawisys/db";
import { cn } from "@wawisys/ui";
import { allowed, requireTenant } from "@/lib/session";

/*
 * Handy: Reiter oben für Bereiche, die in der Leiste unten keinen Platz haben (Len, 02.11.) –
 * „Artikel | Lager | Einkauf“ und „Kunden | Bewertungen | Rabattcodes“. Am Rechner stehen sie in der
 * Seitenleiste; die Reiter sind dort ausgeblendet. Reiter ohne Recht entfallen.
 */
const SECTIONS = {
  artikel: [
    { key: "artikel", href: "/artikel", label: "Artikel", permission: "products:read" },
    { key: "lager", href: "/lager", label: "Lager", permission: "stock:read" },
    { key: "einkauf", href: "/einkauf", label: "Einkauf", permission: "purchasing:read" },
  ],
  kunden: [
    { key: "kunden", href: "/kunden", label: "Kunden", permission: "customers:read" },
    { key: "gruppen", href: "/kunden/gruppen", label: "Gruppen", permission: "customers:read" },
    { key: "bewertungen", href: "/bewertungen", label: "Bewertungen", permission: "reviews:write" },
    {
      key: "rabattcodes",
      href: "/kunden/rabattcodes",
      label: "Rabattcodes",
      permission: "discounts:write",
    },
    {
      key: "newsletter",
      href: "/kunden/newsletter",
      label: "Newsletter",
      permission: "customers:read",
    },
  ],
} as const satisfies Record<
  string,
  readonly { key: string; href: string; label: string; permission: Permission }[]
>;

type Section = keyof typeof SECTIONS;
type TabKey<S extends Section> = (typeof SECTIONS)[S][number]["key"];

const COLS = ["", "", "grid-cols-2", "grid-cols-3"] as const;

export async function SectionTabs<S extends Section>({
  section,
  current,
}: {
  section: S;
  current: TabKey<S>;
}) {
  const context = await requireTenant();
  const tabs = SECTIONS[section].filter((t) => allowed(context, t.permission));
  if (tabs.length < 2) return null;
  return (
    <nav aria-label="Bereich" className="mb-4 md:hidden">
      <ul
        className={cn(
          "grid rounded-control border border-border bg-surface p-1",
          COLS[tabs.length],
        )}
      >
        {tabs.map((tab) => (
          <li key={tab.key}>
            <Link
              href={tab.href}
              aria-current={current === tab.key ? "page" : undefined}
              className={cn(
                "flex min-h-11 items-center justify-center rounded-control text-sm",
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
