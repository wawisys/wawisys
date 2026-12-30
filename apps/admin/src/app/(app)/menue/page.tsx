import type { Metadata } from "next";
import Link from "next/link";
import {
  MENU_LOCATION_LABELS,
  getReviewSettings,
  getShopFrame,
  needsCancelButton,
  listCategories,
  listContentPages,
  listStorefrontCategories,
  menuContent,
  shopMenuItems,
  withTenant,
  type MenuLocation,
} from "@wawisys/db";
import { PageHeader } from "@/components/page-header";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/session";
import { FooterEditor } from "./footer-editor";
import { MenuEditor, type MenuTarget } from "./menu-editor";
import { TopbarEditor } from "./topbar-editor";

export const metadata: Metadata = { title: "Menü" };

/*
 * Menüs des Shops (Phase N, N2): Kopf- und Fußzeile zusammenstellen. Ohne gespeichertes Menü zeigt
 * der Editor das Standardmenü, so wie der Shop es gerade zeigt.
 */

/** Ort im Menü ↔ Adresse (?ort=…) */
const SLUGS: Record<MenuLocation, string> = {
  header: "kopfzeile",
  footer: "fusszeile",
  footer2: "fusszeile-2",
};

/** Alle Reiter in der Reihenfolge des Shops, von oben nach unten */
const TABS: { slug: string; label: string }[] = [
  { slug: "top-leiste", label: "Top-Leiste" },
  { slug: SLUGS.header, label: MENU_LOCATION_LABELS.header },
  { slug: "fusszeile-aufbau", label: "Fußzeile gestalten" },
  { slug: SLUGS.footer, label: MENU_LOCATION_LABELS.footer },
  { slug: SLUGS.footer2, label: MENU_LOCATION_LABELS.footer2 },
];

type Props = { searchParams: Promise<{ ort?: string }> };

export default async function MenuPage({ searchParams }: Props) {
  const { tenant } = await requirePermission("shop:design");
  const ort = (await searchParams).ort;
  const location = (Object.keys(SLUGS) as MenuLocation[]).find((l) => SLUGS[l] === ort) ?? "header";
  const tab = TABS.find((t) => t.slug === ort)?.slug ?? SLUGS.header;
  const { menus, targets, subscriptions, reviews, frame } = await withTenant(
    db,
    tenant.tenantId,
    async (tx) => {
      const visible = await listStorefrontCategories(tx);
      const subscriptions = await needsCancelButton(tx);
      const reviews = (await getReviewSettings(tx)).enabled;
      const sources = { categories: visible, ...(await menuContent(tx)), subscriptions, reviews };
      const visibleIds = new Set(visible.map((c) => c.id));
      const all = await listCategories(tx);
      const content = await listContentPages(tx);
      // Auswahl im Editor: alles, mit Hinweis, was der Shop gerade nicht zeigt
      const targets: MenuTarget[] = [
        ...all.map((c) => ({
          kind: "category" as const,
          id: c.id,
          name: c.name,
          hidden: visibleIds.has(c.id) ? null : "ohne sichtbare Artikel",
        })),
        ...content.map((p) => ({
          kind: p.kind,
          id: p.id,
          name: p.title,
          hidden: p.status === "published" ? null : "Entwurf",
        })),
      ];
      return {
        menus: await shopMenuItems(tx, sources),
        targets,
        subscriptions,
        reviews,
        frame: await getShopFrame(tx),
      };
    },
  );
  const menu = menus[location];

  return (
    <>
      <PageHeader title="Menü" />
      <div className="space-y-6">
        <p className="text-sm text-muted">
          Stelle zusammen, was im Shop ganz oben in der Top-Leiste, darunter in der Kopfzeile und
          unten in den beiden Fußzeilen steht: Kategorien, Seiten, Beiträge, den Blog, „Alle
          Bewertungen“ oder eigene Links. Die Kopfzeile kann Untermenüs haben. Gesetzlich
          vorgeschriebene Einträge (Rechtsseiten in Fußzeile 1, „Vertrag widerrufen“ und „Verträge
          hier kündigen“ in Fußzeile 2) lassen sich verschieben, aber nicht entfernen. Neue Seiten
          legst du unter{" "}
          <Link href="/inhalte" className="font-medium text-brand underline">
            Content
          </Link>{" "}
          an.
        </p>
        <nav aria-label="Menü wählen" className="flex flex-wrap gap-2">
          {TABS.map((t) => (
            <Link
              key={t.slug}
              href={`/menue${t.slug === SLUGS.header ? "" : `?ort=${t.slug}`}`}
              aria-current={t.slug === tab ? "page" : undefined}
              className="inline-flex min-h-11 items-center rounded-control border border-border px-4 text-sm font-medium aria-[current=page]:border-brand aria-[current=page]:bg-brand-soft aria-[current=page]:text-brand"
            >
              {t.label}
            </Link>
          ))}
        </nav>
        {tab === "top-leiste" ? (
          <TopbarEditor initial={frame.topbar} />
        ) : tab === "fusszeile-aufbau" ? (
          <FooterEditor initial={frame.footer} shopName={tenant.name} />
        ) : (
          <MenuEditor
            key={location}
            location={location}
            initial={menu.items}
            custom={menu.custom}
            targets={targets}
            subscriptions={subscriptions}
            reviews={reviews}
          />
        )}
      </div>
    </>
  );
}
