import Link from "next/link";
import { cn } from "@wawisys/ui";
import { allowed, type TenantContext } from "@/lib/session";

/* Reiter des KI Automaten – auf Handy und Rechner (eigener Bereich, Len 27.12.: „Eigener Punkt“) */

const TABS = [
  { key: "uebersicht", href: "/automat", label: "Übersicht" },
  { key: "banner", href: "/automat/banner", label: "Banner" },
  { key: "mail", href: "/automat/mail", label: "E-Mail" },
  { key: "restposten", href: "/automat/restposten", label: "Restposten" },
  { key: "preise", href: "/automat/preise", label: "Preise" },
  { key: "nachbestellen", href: "/automat/nachbestellen", label: "Nachbestellen" },
  { key: "protokoll", href: "/automat/protokoll", label: "Protokoll" },
  { key: "einstellungen", href: "/automat/einstellungen", label: "Einstellungen" },
] as const;

export function AutomatTabs({
  context,
  current,
}: {
  context: TenantContext;
  current: (typeof TABS)[number]["key"];
}) {
  const tabs = TABS.filter(
    (t) => t.key !== "einstellungen" || allowed(context, "automations:write"),
  );
  return (
    <nav aria-label="KI Automat" className="mb-4">
      <ul className="flex gap-1 overflow-x-auto rounded-control border border-border bg-surface p-1">
        {tabs.map((tab) => (
          <li key={tab.key} className="flex-1 shrink-0">
            <Link
              href={tab.href}
              aria-current={current === tab.key ? "page" : undefined}
              className={cn(
                "flex min-h-11 items-center justify-center rounded-control px-2 text-sm whitespace-nowrap",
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
