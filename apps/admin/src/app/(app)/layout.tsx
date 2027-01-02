import type { ReactNode } from "react";
import Link from "next/link";
import { customAppPages, missingAcceptances, subscriptionsInUse, withTenant } from "@wawisys/db";
import { LEGAL_VERSIONS } from "@wawisys/legal";
import { BackButton } from "@/components/back-button";
import { BottomNav, SideNav } from "@/components/nav";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { allowed, requireTenant } from "@/lib/session";
import type { NavKey } from "@/components/nav";

/**
 * Admin-Shell, mobile-first: Inhalt mit Bottom-Navigation auf dem Handy, Sidebar ab md.
 * Jede Seite darunter ist nur angemeldet und mit Tenant erreichbar.
 */
export default async function AppLayout({ children }: { children: ReactNode }) {
  const context = await requireTenant();
  const { tenant } = context;
  // Menüpunkte nach Rolle; die Seiten prüfen das Recht selbst noch einmal
  const hidden: NavKey[] = [];
  if (!allowed(context, "products:read")) hidden.push("/artikel");
  if (!allowed(context, "stock:read")) hidden.push("/lager");
  if (!allowed(context, "purchasing:read")) hidden.push("/einkauf");
  if (!allowed(context, "automations:approve")) hidden.push("/automat");
  if (!allowed(context, "reviews:write")) hidden.push("/bewertungen");
  if (!allowed(context, "discounts:write")) hidden.push("/kunden/rabattcodes");
  if (!allowed(context, "orders:read")) hidden.push("/bestellungen");
  if (!allowed(context, "customers:read")) hidden.push("/kunden", "/kunden/newsletter");
  if (!allowed(context, "shop:design"))
    hidden.push("/einstellungen/shop/seiten", "/medien", "/inhalte", "/menue", "/seo");
  // „Abos“ erst, wenn es einen Abo-Plan oder ein Abo gibt (Sprint S5); „Apps“ erst, wenn eine
  // verbundene App eine eigene Seite hat (Sprint F2) – sonst reicht Einstellungen → Apps
  const seesAbos = allowed(context, "subscriptions:read");
  const [abos, pages] = await withTenant(db, tenant.tenantId, async (tx) => [
    seesAbos && (await subscriptionsInUse(tx)),
    await customAppPages(tx, tenant.role),
  ]);
  if (!abos) hidden.push("/abos");
  if (pages.length === 0) hidden.push("/apps");
  // Neuer Stand von AGB/AVV oder Konto von vor der Pflicht-Checkbox: Inhaber bestätigen einmal
  const legalOpen =
    !env.SELF_HOSTED &&
    allowed(context, "billing:write") &&
    (await missingAcceptances(db, context.session.user.id, LEGAL_VERSIONS)).length > 0;
  return (
    <div className="md:flex">
      <aside className="hidden md:sticky md:top-0 md:flex md:h-dvh md:w-60 md:shrink-0 md:flex-col md:border-r md:border-border md:bg-surface md:p-4">
        <p className="px-3 text-lg font-semibold tracking-tight">wawisys</p>
        <p className="mb-6 truncate px-3 text-sm text-muted">{tenant.name}</p>
        <SideNav hidden={hidden} />
      </aside>
      <div className="min-w-0 flex-1">
        <header className="sticky top-0 z-10 flex min-h-14 items-center border-b border-border bg-surface/90 px-4 backdrop-blur md:hidden">
          <p className="truncate font-semibold">{tenant.name}</p>
        </header>
        {/* Seiten mit data-wide (Shop-Editor) nutzen die ganze Breite */}
        <main className="mx-auto w-full max-w-5xl px-4 py-6 pb-24 has-[[data-wide]]:max-w-none md:px-8 md:py-10 md:pb-10">
          {legalOpen ? (
            <p className="mb-6 rounded-control border border-info/30 bg-info/10 px-4 py-3 text-sm">
              AGB und Auftragsverarbeitungsvertrag haben einen neuen Stand.{" "}
              <Link href="/einstellungen/rechtliches" className="font-medium underline">
                Jetzt ansehen und bestätigen
              </Link>
            </p>
          ) : null}
          <BackButton />
          {children}
        </main>
      </div>
      <BottomNav hidden={hidden} />
    </div>
  );
}
