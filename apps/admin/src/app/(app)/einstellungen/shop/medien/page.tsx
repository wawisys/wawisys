import type { Metadata } from "next";
import Link from "next/link";
import { Trash2 } from "lucide-react";
import { getDesign, mediaUsage, withTenant, type MediaUse } from "@wawisys/db";
import { Alert, Badge, Card, cn } from "@wawisys/ui";
import { ConfirmButton } from "@/components/confirm-button";
import { PageHeader } from "@/components/page-header";
import { db } from "@/lib/db";
import {
  formatBytes,
  KEEP_NEW_MS,
  listMedia,
  MEDIA_FOLDERS,
  type MediaFile,
} from "@/lib/media-library";
import { requirePermission } from "@/lib/session";
import { deleteMediaAction, deleteUnusedMediaAction } from "./actions";

export const metadata: Metadata = { title: "Medien" };

const FILTERS = {
  alle: "Alle",
  ungenutzt: "Ungenutzt",
  genutzt: "Verwendet",
} as const;
type Filter = keyof typeof FILTERS;

const HINTS = {
  geloescht: { tone: "success", text: "Bild gelöscht." },
  verwendet: {
    tone: "danger",
    text: "Nicht gelöscht: Das Bild wird verwendet oder ist jünger als 24 Stunden.",
  },
  fehler: { tone: "danger", text: "Das hat nicht geklappt. Bitte die Seite neu laden." },
} as const;

interface Item extends MediaFile {
  uses: MediaUse[];
  fresh: boolean;
}

/** Bilder mit Verwendung; „frisch“ = jünger als 24 Stunden (bleibt beim Aufräumen stehen) */
async function loadItems(tenantId: string): Promise<Item[]> {
  const files = await listMedia(tenantId);
  const usage = await withTenant(db, tenantId, async (tx) => {
    const design = await getDesign(tx);
    return design
      ? mediaUsage(
          tx,
          design.shopId,
          files.map((f) => f.basePath),
        )
      : new Map<string, MediaUse[]>();
  });
  const now = Date.now();
  return files.map((f) => ({
    ...f,
    uses: usage.get(f.basePath) ?? [],
    fresh: now - f.createdAt.getTime() < KEEP_NEW_MS,
  }));
}

export default async function MediaPage({
  searchParams,
}: {
  searchParams: Promise<{ filter?: string; hinweis?: string; anzahl?: string }>;
}) {
  const { tenant } = await requirePermission("shop:design");
  const params = await searchParams;
  const filter: Filter =
    params.filter && Object.hasOwn(FILTERS, params.filter) ? (params.filter as Filter) : "alle";

  const items = await loadItems(tenant.tenantId);
  const unused = items.filter((i) => i.uses.length === 0);
  const removable = unused.filter((i) => !i.fresh);
  const shown = items.filter((i) =>
    filter === "alle" ? true : filter === "ungenutzt" ? i.uses.length === 0 : i.uses.length > 0,
  );
  const total = items.reduce((sum, i) => sum + i.bytes, 0);
  const removableBytes = removable.reduce((sum, i) => sum + i.bytes, 0);

  const hint =
    params.hinweis === "aufgeraeumt"
      ? {
          tone: "success" as const,
          text: `${Number(params.anzahl) || 0} ungenutzte Bilder gelöscht.`,
        }
      : params.hinweis && Object.hasOwn(HINTS, params.hinweis)
        ? HINTS[params.hinweis as keyof typeof HINTS]
        : null;

  return (
    <>
      <PageHeader title="Medien" />
      <div className="space-y-6">
        {hint ? <Alert tone={hint.tone}>{hint.text}</Alert> : null}
        <p className="-mt-2 text-sm text-muted">
          Bilder, die du für Design, Shop-Editor, Seiten und Blog hochgeladen hast. Als verwendet
          zählt ein Bild im veröffentlichten Shop, im Entwurf, in einer früheren Version, in einer
          Seite, einem Beitrag oder einem Newsletter. Produktbilder findest du beim Artikel.
        </p>

        <Card className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <dl className="grid grid-cols-3 gap-4 text-sm">
            <div>
              <dt className="text-muted">Bilder</dt>
              <dd className="text-lg font-semibold">{items.length}</dd>
            </div>
            <div>
              <dt className="text-muted">Speicher</dt>
              <dd className="text-lg font-semibold">{formatBytes(total)}</dd>
            </div>
            <div>
              <dt className="text-muted">Ungenutzt</dt>
              <dd className="text-lg font-semibold">{unused.length}</dd>
            </div>
          </dl>
          {removable.length > 0 ? (
            <form action={deleteUnusedMediaAction}>
              <ConfirmButton
                variant="danger"
                question={`${removable.length} ungenutzte Bilder endgültig löschen? Das lässt sich nicht rückgängig machen.`}
              >
                <Trash2 aria-hidden className="size-4" />
                Ungenutzte löschen ({removable.length}, {formatBytes(removableBytes)})
              </ConfirmButton>
            </form>
          ) : (
            <p className="text-sm text-muted">Nichts aufzuräumen.</p>
          )}
        </Card>

        <nav aria-label="Filter" className="flex flex-wrap gap-2">
          {(Object.keys(FILTERS) as Filter[]).map((key) => (
            <Link
              key={key}
              href={key === "alle" ? "/einstellungen/shop/medien" : `?filter=${key}`}
              aria-current={filter === key ? "page" : undefined}
              className={cn(
                "inline-flex min-h-11 items-center rounded-full border px-4 text-sm",
                filter === key
                  ? "border-brand bg-brand-soft font-medium text-brand-text"
                  : "border-border bg-surface text-muted hover:text-text",
              )}
            >
              {FILTERS[key]}
              {key === "ungenutzt" ? ` (${unused.length})` : null}
            </Link>
          ))}
        </nav>

        {shown.length === 0 ? (
          <Card>
            <p className="text-sm text-muted">
              {items.length === 0
                ? "Noch keine Bilder hochgeladen."
                : "Keine Bilder in dieser Auswahl."}
            </p>
          </Card>
        ) : (
          <ul className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
            {shown.map((item) => (
              <MediaCard key={item.basePath} item={item} />
            ))}
          </ul>
        )}
      </div>
    </>
  );
}

function MediaCard({ item }: { item: Item }) {
  const thumb = item.widths.find((w) => w >= 320) ?? item.widths.at(-1);
  const unused = item.uses.length === 0;
  return (
    <li className="flex flex-col overflow-hidden rounded-card border border-border bg-surface">
      {/* eslint-disable-next-line @next/next/no-img-element -- eigene, schon verkleinerte Datei */}
      <img
        src={`/media/${item.basePath}-${thumb}.webp`}
        alt=""
        loading="lazy"
        className="aspect-square w-full bg-surface-2 object-cover"
      />
      <div className="flex flex-1 flex-col gap-2 p-3 text-sm">
        <div className="flex flex-wrap gap-1">
          {unused ? (
            <Badge tone={item.fresh ? "info" : "warning"}>{item.fresh ? "Neu" : "Ungenutzt"}</Badge>
          ) : (
            <Badge tone="brand">Verwendet</Badge>
          )}
          <Badge>{MEDIA_FOLDERS[item.folder]}</Badge>
        </div>
        <p className="text-muted">
          {item.createdAt.toLocaleDateString("de-DE", { timeZone: "Europe/Berlin" })} ·{" "}
          {formatBytes(item.bytes)} · bis {item.widths.at(-1)} px
        </p>
        {unused ? (
          item.fresh ? (
            <p className="text-muted">
              Gerade hochgeladen – bleibt 24 Stunden, falls es noch gespeichert wird.
            </p>
          ) : null
        ) : (
          <ul className="space-y-1">
            {item.uses.slice(0, 3).map((use, index) => (
              <li key={`${index}-${use.label}`}>
                {use.href ? (
                  <Link href={use.href} className="underline underline-offset-2">
                    {use.label}
                  </Link>
                ) : (
                  use.label
                )}
              </li>
            ))}
            {item.uses.length > 3 ? (
              <li className="text-muted">und {item.uses.length - 3} weitere</li>
            ) : null}
          </ul>
        )}
        {unused && !item.fresh ? (
          <form action={deleteMediaAction} className="mt-auto">
            <input type="hidden" name="basePath" value={item.basePath} />
            <ConfirmButton
              variant="secondary"
              className="w-full"
              question="Dieses Bild endgültig löschen?"
            >
              <Trash2 aria-hidden className="size-4" />
              Löschen
            </ConfirmButton>
          </form>
        ) : null}
      </div>
    </li>
  );
}
