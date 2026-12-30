import type { Metadata } from "next";
import Link from "next/link";
import {
  Blocks,
  Building2,
  Calculator,
  FileText,
  ChevronRight,
  CreditCard,
  Globe,
  Mail,
  PackageOpen,
  Percent,
  Repeat,
  Receipt,
  Rocket,
  Scale,
  Star,
  Store,
  KeyRound,
  Palette,
  Truck,
  Warehouse,
  UsersRound,
  Webhook,
  type LucideIcon,
  Menu,
  SearchCheck,
  LifeBuoy,
  ShieldCheck,
  LockKeyhole,
  Sparkles,
  Images,
} from "lucide-react";
import { APPS } from "@wawisys/apps";
import { ROLES, type Permission } from "@wawisys/db";
import { AppIcon, Button, buttonClass, Card } from "@wawisys/ui";
import { tenantApps } from "@/lib/apps";
import { env, SOURCE_CODE_URL, VERSION_LABEL } from "@/lib/env";
import { isOperator } from "@/lib/operator";
import { allowed, requireTenant } from "@/lib/session";
import { signOut } from "../../(auth)/actions";
import { switchTenant } from "./actions";
import { PageHeader } from "@/components/page-header";

export const metadata: Metadata = { title: "Einstellungen" };

const SETTINGS = [
  // Zuerst: der Weg zum eigenen Shop (Len, 27.10.)
  {
    href: "/einstellungen/livegang",
    label: "Shop eröffnen",
    icon: Rocket,
    permission: "shop:publish",
  },
  { href: "/apps", label: "Apps", icon: Blocks },
  // KI Automat (Sprint 3): auf dem Handy hier, am Rechner in der Seitenleiste
  {
    href: "/automat",
    label: "KI Automat",
    icon: Sparkles,
    permission: "automations:approve",
  },
  { href: "/einstellungen/team", label: "Team", icon: UsersRound, permission: "team:write" },
  {
    href: "/einstellungen/tarif",
    label: "Abo-Tarif",
    icon: Receipt,
    permission: "billing:write",
  },
  { href: "/einstellungen/lager", label: "Lager", icon: Warehouse, permission: "settings:write" },
  {
    href: "/einstellungen/bewertungen",
    label: "Bewertungen",
    icon: Star,
    permission: "reviews:write",
  },
  {
    href: "/kunden/rabattcodes",
    label: "Rabattcodes",
    icon: Percent,
    permission: "discounts:write",
  },
  {
    href: "/einstellungen/firma",
    label: "Firmenprofil",
    icon: Building2,
    permission: "settings:write",
  },
  {
    href: "/einstellungen/shop",
    label: "Shop gestalten",
    icon: Palette,
    permission: "shop:design",
  },

  {
    href: "/einstellungen/buchhaltung",
    label: "Buchhaltung (DATEV)",
    icon: Calculator,
    permission: "reports:read",
  },
  {
    href: "/einstellungen/zahlung",
    label: "Zahlung",
    icon: CreditCard,
    permission: "payments:write",
  },
  { href: "/einstellungen/domains", label: "Domains", icon: Globe, permission: "domains:write" },
  {
    href: "/einstellungen/umzug",
    label: "Umzug (Shops und Warenwirtschaften)",
    icon: PackageOpen,
    permission: "import:run",
  },
  {
    href: "/einstellungen/rechtliches",
    label: "Rechtliches (AGB, AVV)",
    icon: FileText,
    permission: "billing:write",
  },
  {
    href: "/einstellungen/rechtstexte",
    label: "Rechtstexte",
    icon: Scale,
    permission: "settings:write",
  },
  { href: "/einstellungen/versand", label: "Versand", icon: Truck, permission: "settings:write" },
  {
    href: "/einstellungen/e-mail",
    label: "E-Mail-Versand (eigener Mailserver)",
    icon: Mail,
    permission: "settings:write",
  },
  {
    href: "/einstellungen/marktplaetze",
    label: "Marktplätze (eBay, Amazon, OTTO)",
    icon: Store,
    permission: "settings:write",
  },
  {
    href: "/einstellungen/abos",
    label: "Abos",
    icon: Repeat,
    permission: "subscriptions:write",
  },
  {
    href: "/einstellungen/api-schluessel",
    label: "API-Schlüssel",
    icon: KeyRound,
    permission: "apikeys:write",
  },
  {
    href: "/einstellungen/webhooks",
    label: "Webhooks",
    icon: Webhook,
    permission: "apikeys:write",
  },
] as const satisfies readonly {
  href: string;
  label: string;
  icon: LucideIcon;
  /** Ohne Angabe sieht jede Rolle den Eintrag */
  permission?: Permission;
}[];

const CLOUD_ONLY = new Set<string>(["/einstellungen/tarif", "/einstellungen/rechtliches"]);

/** Auf dem Handy fehlt die linke Navigation – dort stehen Content, Menü und Hilfe hier (Phase N) */
const MOBILE_ONLY = [
  {
    href: "/inhalte",
    label: "Content (Seiten und Beiträge)",
    icon: FileText,
    permission: "shop:design",
  },
  { href: "/medien", label: "Medien (alle Bilder)", icon: Images, permission: "shop:design" },
  { href: "/menue", label: "Menü", icon: Menu, permission: "shop:design" },
  { href: "/seo", label: "SEO", icon: SearchCheck, permission: "shop:design" },
  { href: "/hilfe", label: "Hilfe", icon: LifeBuoy },
] as const satisfies readonly {
  href: string;
  label: string;
  icon: LucideIcon;
  permission?: Permission;
}[];

export default async function MorePage() {
  const context = await requireTenant();
  const { session, tenant, tenants } = context;
  const links = SETTINGS.filter(
    (s) =>
      (!("permission" in s) || allowed(context, s.permission)) &&
      // Selbst gehostet: kein Tarif und keine AGB/AVV eines Cloud-Betreibers
      !(env.SELF_HOSTED && CLOUD_ONLY.has(s.href)),
  );
  const mobileLinks = MOBILE_ONLY.filter(
    (s) => !("permission" in s) || allowed(context, s.permission),
  );
  const { installed } = await tenantApps(tenant.tenantId);
  const apps = APPS.filter((app) => installed.includes(app.id));

  return (
    <>
      <PageHeader title="Einstellungen" />
      <div className="space-y-6">
        <Card className="p-0 sm:p-0 md:hidden">
          <ul className="divide-y divide-border">
            {mobileLinks.map(({ href, label, icon: Icon }) => (
              <li key={href}>
                <Link href={href} className="flex min-h-14 items-center gap-3 px-4 hover:bg-bg">
                  <Icon aria-hidden className="size-5 text-muted" />
                  <span className="flex-1">{label}</span>
                  <ChevronRight aria-hidden className="size-4 text-muted" />
                </Link>
              </li>
            ))}
          </ul>
        </Card>
        {links.length > 0 ? (
          <Card className="p-0 sm:p-0">
            <ul className="divide-y divide-border">
              {links.map(({ href, label, icon: Icon }) => (
                <li key={href}>
                  <Link href={href} className="flex min-h-14 items-center gap-3 px-4 hover:bg-bg">
                    <Icon aria-hidden className="size-5 text-muted" />
                    <span className="flex-1">{label}</span>
                    <ChevronRight aria-hidden className="size-4 text-muted" />
                  </Link>
                </li>
              ))}
            </ul>
          </Card>
        ) : null}

        {apps.length > 0 ? (
          <section className="space-y-3">
            <h2 className="font-medium">Installierte Apps</h2>
            <Card className="p-0 sm:p-0">
              <ul className="divide-y divide-border">
                {apps.map((app) => (
                  <li key={app.id}>
                    {/* Direkt in die Einstellungen der App, sonst ihre Seite im Katalog */}
                    <Link
                      href={app.ziel ?? `/apps/${app.slug}`}
                      className="flex min-h-16 items-center gap-3 px-4 py-2 hover:bg-bg"
                    >
                      <AppIcon label={app.kuerzel} tone={app.ton} />
                      <span className="min-w-0 flex-1">
                        <span className="block">{app.name}</span>
                        <span className="block truncate text-sm text-muted">{app.kurz}</span>
                      </span>
                      <ChevronRight aria-hidden className="size-4 text-muted" />
                    </Link>
                  </li>
                ))}
              </ul>
            </Card>
          </section>
        ) : null}

        {tenants.length > 1 ? (
          <Card className="space-y-3">
            <h2 className="font-medium">Firma wechseln</h2>
            <ul className="space-y-2">
              {tenants.map((t) => (
                <li key={t.tenantId}>
                  <form action={switchTenant}>
                    <input type="hidden" name="tenantId" value={t.tenantId} />
                    <Button
                      type="submit"
                      variant={t.tenantId === tenant.tenantId ? "primary" : "secondary"}
                      className="w-full justify-between"
                    >
                      {t.name}
                      <span className="text-xs opacity-80">{ROLES[t.role].label}</span>
                    </Button>
                  </form>
                </li>
              ))}
            </ul>
          </Card>
        ) : null}

        {isOperator(session) ? (
          <Card className="p-0 sm:p-0">
            <Link href="/betrieb" className="flex min-h-14 items-center gap-3 px-4 hover:bg-bg">
              <ShieldCheck aria-hidden className="size-5 text-muted" />
              <span className="flex-1">Betrieb (alle Firmen)</span>
              <ChevronRight aria-hidden className="size-4 text-muted" />
            </Link>
          </Card>
        ) : null}

        <Card className="space-y-3">
          <p className="text-sm text-muted">Angemeldet als {session.user.email}</p>
          <div className="flex flex-col gap-2 sm:flex-row">
            <Link
              href="/einstellungen/passwort"
              className={buttonClass("secondary", "w-full sm:w-auto")}
            >
              <LockKeyhole aria-hidden className="size-4" />
              Passwort ändern
            </Link>
            <form action={signOut}>
              <Button type="submit" variant="secondary" className="w-full sm:w-auto">
                Abmelden
              </Button>
            </form>
          </div>
        </Card>

        <div className="text-center text-sm text-muted">
          <p>{VERSION_LABEL}</p>
          {SOURCE_CODE_URL ? (
            <p>
              wawisys ist Open Source unter der AGPL-3.0.{" "}
              <a
                href={SOURCE_CODE_URL}
                className="inline-flex min-h-11 items-center underline hover:text-brand"
                rel="noopener"
              >
                Quellcode
              </a>
            </p>
          ) : null}
        </div>
      </div>
    </>
  );
}
