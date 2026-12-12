import type { Metadata } from "next";
import Link from "next/link";
import {
  designImages,
  getDesign,
  homeSections,
  listCategories,
  listContentPages,
  menuContent,
  pickProducts,
  withTenant,
} from "@wawisys/db";
import { contentPath } from "@wawisys/db/content";
import { pickWidth } from "@wawisys/media/srcset";
import { Button, buttonClass, Card } from "@wawisys/ui";
import { PageHeader } from "@/components/page-header";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/session";
import { convertPageAction } from "./actions";
import { TARGET_LABELS, TARGET_PLACE, type FixedTarget } from "@/lib/page-input";
import { PageEditor, type EditorTarget } from "./page-editor";
import { PagePicker } from "./page-picker";

export const metadata: Metadata = { title: "Seiten gestalten" };

/** Feste Vorlagen in der Seitenwahl */
const FIXED = Object.fromEntries(
  Object.entries(TARGET_LABELS).map(([id, label]) => [id, { label }]),
) as Record<FixedTarget, { label: string }>;

/**
 * Seiten-Editor (Phase W): Startseite und Landingpages aus Abschnitten, Vorschau mit dem Entwurf.
 * ?seite=<id> wählt eine Inhaltsseite; ohne Vorlage zeigt sie ihren Text und lässt sich umwandeln.
 */
export default async function PagesEditorPage({
  searchParams,
}: {
  searchParams: Promise<{ seite?: string }>;
}) {
  const { tenant } = await requirePermission("shop:design");
  const { seite } = await searchParams;
  const data = await withTenant(db, tenant.tenantId, async (tx) => {
    const design = await getDesign(tx);
    if (!design) return null;
    return {
      design,
      images: await designImages(tx, design.shopId, 60),
      categories: await listCategories(tx),
      content: await menuContent(tx),
      pages: (await listContentPages(tx)).filter((p) => p.kind === "page"),
      // Beispiel für die Vorschau der Produktseiten-Vorlage
      sample: (await pickProducts(tx, { q: "", limit: 1 })).find((p) => p.active) ?? null,
    };
  });
  if (!data) return <PageHeader title="Seiten gestalten" />;
  const theme = data.design.draft ?? data.design.live;
  const { categories, content, pages } = data;
  const page = seite ? pages.find((p) => p.id === seite) : undefined;
  const fixed = seite && Object.hasOwn(FIXED, seite) ? (seite as keyof typeof FIXED) : null;
  const choices = [
    ...Object.entries(FIXED).map(([id, f]) => ({ id, label: f.label })),
    ...pages.map((p) => ({
      id: p.id,
      label: `${p.title}${theme.templates.pages[p.id] ? " · Landingpage" : ""}${p.status === "draft" ? " (Entwurf)" : ""}`,
    })),
  ];
  const picker = <PagePicker choices={choices} current={page?.id ?? fixed ?? "home"} />;

  if (page && !theme.templates.pages[page.id]) {
    return (
      <div className="space-y-4">
        <PageHeader title="Seiten gestalten" />
        {picker}
        <Card className="space-y-3">
          <h2 className="font-medium">„{page.title}“ ist eine Textseite</h2>
          <p className="text-sm text-muted">
            Sie zeigt ihren Text aus „Inhalte“. Mit Abschnitten wird sie zur Landingpage – ihr
            bisheriger Text kommt als erster Textblock mit.
          </p>
          <div className="flex flex-wrap gap-2">
            <form action={convertPageAction.bind(null, page.id)}>
              <Button type="submit">Mit Abschnitten gestalten</Button>
            </form>
            <Link href={`/inhalte/${page.id}`} className={buttonClass("secondary")}>
              Text bearbeiten
            </Link>
          </div>
        </Card>
      </div>
    );
  }

  const links = [
    { label: "Startseite", href: "/" },
    { label: "Alle Artikel", href: "/alle" },
    ...categories.map((c) => ({ label: `Kategorie: ${c.name}`, href: `/kategorie/${c.slug}` })),
    ...content.pages.map((p) => ({
      label: `Seite: ${p.title}`,
      href: contentPath("page", p.slug),
    })),
    ...(content.posts.length > 0 ? [{ label: "Blog", href: "/blog" }] : []),
    ...content.posts.map((p) => ({ label: `Beitrag: ${p.title}`, href: `/blog/${p.slug}` })),
  ];
  const key = fixed ?? "home";
  const target: EditorTarget = page
    ? {
        key: page.id,
        title: page.title,
        path: contentPath("page", page.slug),
        place: "main",
        page: { id: page.id, draft: page.status === "draft" },
      }
    : {
        key,
        title: FIXED[key].label,
        path:
          key === "product"
            ? data.sample
              ? `/produkt/${data.sample.slug}`
              : ""
            : key === "category"
              ? categories[0]
                ? `/kategorie/${categories[0].slug}`
                : ""
              : "",
        place: TARGET_PLACE[key],
        page: null,
      };
  const initial = page
    ? theme.templates.pages[page.id]!
    : key === "home"
      ? homeSections(theme)
      : theme.templates[key];
  return (
    <PageEditor
      key={target.key}
      target={target}
      initial={initial}
      picker={picker}
      data={{
        images: data.images.map((i) => ({
          id: i.id,
          label: i.label,
          url: `/media/${i.image.basePath}-${pickWidth(i.image, 320)}.webp`,
        })),
        categories: categories.map((c) => ({ id: c.id, name: c.name })),
        links,
      }}
    />
  );
}
