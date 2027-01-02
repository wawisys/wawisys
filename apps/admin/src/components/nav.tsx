"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Blocks,
  FileText,
  House,
  Images,
  LayoutTemplate,
  LifeBuoy,
  Mail,
  Menu,
  SearchCheck,
  Package,
  Percent,
  Repeat,
  Settings,
  ShoppingBag,
  Sparkles,
  Star,
  Truck,
  Users,
  Warehouse,
} from "lucide-react";
import { cn } from "@wawisys/ui";

/**
 * `mobile: false` = nicht in der Leiste unten (dort sind fünf Plätze); „Abos“ erreicht man auf dem
 * Handy als Reiter unter „Bestellungen“ (Sprint S5), „Lager“ und „Einkauf“ unter „Artikel“, „Bewertungen“ und
 * „Rabatte“ unter „Kunden“ (Len, 02.11.), Content, Menü und Hilfe über „Einstellungen“
 * (Phase N).
 */
const ITEMS = [
  { href: "/", label: "Dashboard", icon: House, mobile: true },
  { href: "/artikel", label: "Artikel", icon: Package, mobile: true },
  { href: "/lager", label: "Lager", icon: Warehouse, mobile: false },
  { href: "/einkauf", label: "Einkauf", icon: Truck, mobile: false },
  { href: "/automat", label: "KI Automat", icon: Sparkles, mobile: false },
  { href: "/bestellungen", label: "Bestellungen", icon: ShoppingBag, mobile: true },
  { href: "/abos", label: "Abos", icon: Repeat, mobile: false },
  { href: "/kunden", label: "Kunden", icon: Users, mobile: true },
  { href: "/bewertungen", label: "Bewertungen", icon: Star, mobile: false },
  { href: "/kunden/rabattcodes", label: "Rabatte", icon: Percent, mobile: false },
  { href: "/kunden/newsletter", label: "Newsletter", icon: Mail, mobile: false },
  { href: "/einstellungen/shop/seiten", label: "Shop-Editor", icon: LayoutTemplate, mobile: false },
  { href: "/medien", label: "Medien", icon: Images, mobile: false },
  { href: "/inhalte", label: "Content", icon: FileText, mobile: false },
  { href: "/menue", label: "Menü", icon: Menu, mobile: false },
  { href: "/seo", label: "SEO", icon: SearchCheck, mobile: false },
  { href: "/apps", label: "Apps", icon: Blocks, mobile: false },
  { href: "/hilfe", label: "Hilfe", icon: LifeBuoy, mobile: false },
  { href: "/mehr", label: "Einstellungen", icon: Settings, mobile: true },
] as const;

export type NavKey = (typeof ITEMS)[number]["href"];

const EDITOR = "/einstellungen/shop/seiten";

const COLS = ["", "", "grid-cols-2", "grid-cols-3", "grid-cols-4", "grid-cols-5"] as const;

function visible(hidden: readonly NavKey[]) {
  return ITEMS.filter((item) => !hidden.includes(item.href));
}

/** Reiter auf dem Handy: Ihr Bereich in der Leiste unten bleibt dort aktiv */
const MOBILE_PARENT: Record<string, string> = {
  "/abos": "/bestellungen",
  "/lager": "/artikel",
  "/einkauf": "/artikel",
  "/bewertungen": "/kunden",
  "/automat": "/mehr",
  "/apps": "/mehr",
};

/**
 * Der längste passende Eintrag ist aktiv („Rabatte“ unter /kunden/rabattcodes, nicht auch
 * „Kunden“). „Einstellungen“ bleibt aktiv, solange man in den Einstellungen ist. Auf dem Handy
 * (`mobile`) zählen Reiter wie „Abos“ zu ihrem Bereich in der Leiste unten.
 */
function activeHref(pathname: string, hrefs: readonly string[], mobile = false): string | null {
  if (pathname === "/") return hrefs.includes("/") ? "/" : null;
  // Der Shop-Editor hat links einen eigenen Eintrag; auf dem Handy liegt er unter „Einstellungen“
  if (pathname.startsWith(EDITOR) && hrefs.includes(EDITOR)) return EDITOR;
  if (pathname.startsWith("/einstellungen")) return "/mehr";
  let path = pathname;
  if (mobile) {
    const parent = Object.entries(MOBILE_PARENT).find(([from]) => path.startsWith(from));
    if (parent) path = parent[1];
  }
  const matches = hrefs.filter(
    (href) => href !== "/" && (path === href || path.startsWith(`${href}/`)),
  );
  return matches.sort((a, b) => b.length - a.length)[0] ?? null;
}

/** Handy: feste Leiste unten. Ab md: Sidebar (siehe AppShell). */
export function BottomNav({ hidden }: { hidden: readonly NavKey[] }) {
  const pathname = usePathname();
  const items = visible(hidden).filter((item) => item.mobile);
  const current = activeHref(
    pathname,
    items.map((i) => i.href),
    true,
  );
  return (
    <nav
      aria-label="Hauptnavigation"
      className="fixed inset-x-0 bottom-0 z-20 border-t border-border bg-surface pb-[env(safe-area-inset-bottom)] md:hidden"
    >
      <ul className={cn("grid", COLS[items.length])}>
        {items.map(({ href, label, icon: Icon }) => {
          const active = current === href;
          return (
            <li key={href}>
              <Link
                href={href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex min-h-14 flex-col items-center justify-center gap-0.5 text-[11px]",
                  active ? "text-brand" : "text-muted",
                )}
              >
                <Icon aria-hidden className="size-5" />
                {label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

export function SideNav({ hidden }: { hidden: readonly NavKey[] }) {
  const pathname = usePathname();
  const items = visible(hidden);
  const current = activeHref(
    pathname,
    items.map((i) => i.href),
  );
  return (
    <nav aria-label="Hauptnavigation">
      <ul className="space-y-1">
        {items.map(({ href, label, icon: Icon }) => {
          const active = current === href;
          return (
            <li key={href}>
              <Link
                href={href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex min-h-10 items-center gap-3 rounded-control px-3 text-sm",
                  active ? "bg-brand-soft font-medium text-brand" : "text-text hover:bg-surface-2",
                )}
              >
                <Icon aria-hidden className="size-4" />
                {label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
