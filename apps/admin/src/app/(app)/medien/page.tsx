import type { Metadata } from "next";
import Link from "next/link";
import { Search, Trash2 } from "lucide-react";
import {
  getDesign,
  listMediaAssets,
  listProductMedia,
  mediaUsage,
  withTenant,
  type MediaUse,
} from "@wawisys/db";
import { Alert, Badge, Button, Card, cn } from "@wawisys/ui";
import { ConfirmButton } from "@/components/confirm-button";
import { PageHeader } from "@/components/page-header";
import { db } from "@/lib/db";
import { formatBytes, KEEP_NEW_MS, listMedia, MEDIA_FOLDERS } from "@/lib/media-library";
import { allowed, requirePermission } from "@/lib/session";
import { deleteMediaAction, deleteUnusedMediaAction, saveAltAction } from "./actions";
import { MediaUpload } from "./upload";

export const metadata: Metadata = { title: "Medien" };

const KINDS = {
  alle: "Alle",
  design: "Design und Editor",
  inhalte: "Seiten und Blog",
  artikel: "Artikel",
} as const;
type Kind = keyof typeof KINDS;

const FILTERS = {
  alle: "Alle",
  ungenutzt: "Ungenutzt",
  genutzt: "Verwendet",
} as const;
type Filter = keyof typeof FILTERS;

/** So viele Bilder zeigt die Seite höchstens – darüber hilft die Suche */
const SHOWN = 120;

const HINTS = {
  geloescht: { tone: "success", text: "Bild gelöscht." },
  alt: { tone: "success", text: "Alt-Text gespeichert." },
  verwendet: {
    tone: "danger",
    text: "Nicht gelöscht: Das Bild wird verwendet oder ist jünger als 24 Stunden.",
  },
  fehler: { tone: "danger", text: "Das hat nicht geklappt. Bitte die Seite neu laden." },
} as const;

interface Entry {
  key: string;
  kind: "medien" | "artikel";
  basePath: string;
  widths: number[];
  name: string;
  alt: string;
  section: string;
  createdAt: Date;
  bytes: number | null;
  size: string | null;
  /** nur Medien: wo verwendet */
  uses: MediaUse[];
  fresh: boolean;
  productId?: string;
  imageId?: string;
}

async function loadEntries(tenantId: string, withProducts: boolean): Promise<Entry[]> {
  const files = await listMedia(tenantId);
  const { usage, assets, productMedia } = await withTenant(db, tenantId, async (tx) => {
    const design = await getDesign(tx);
    return {
      usage: design
        ? await mediaUsage(
            tx,
            design.shopId,
            files.map((f) => f.basePath),
          )
        : new Map<string, MediaUse[]>(),
      assets: new Map((await listMediaAssets(tx)).map((a) => [a.basePath, a])),
      productMedia: withProducts ? await listProductMedia(tx) : [],
    };
  });
  const now = Date.now();
  const media: Entry[] = files.map((f) => {
    const asset = assets.get(f.basePath);
    return {
      key: f.basePath,
      kind: "medien",
      basePath: f.basePath,
      widths: f.widths,
      name: asset?.name ?? "",
      alt: asset?.alt ?? "",
      section: MEDIA_FOLDERS[f.folder],
      createdAt: f.createdAt,
      bytes: f.bytes,
      size: asset?.width && asset.height ? `${asset.width} × ${asset.height} px` : null,
      uses: usage.get(f.basePath) ?? [],
      fresh: now - f.createdAt.getTime() < KEEP_NEW_MS,
    };
  });
  const productEntries: Entry[] = productMedia.map((p) => ({
    key: p.id,
    kind: "artikel",
    basePath: p.basePath,
    widths: p.widths,
    name: p.title,
    alt: p.alt,
    section: "Artikel",
    createdAt: p.createdAt,
    bytes: null,
    size: `${p.width} × ${p.height} px`,
    uses: [],
    fresh: false,
    productId: p.productId,
    imageId: p.id,
  }));
  return [...media, ...productEntries].sort(
    (a, b) => b.createdAt.getTime() - a.createdAt.getTime(),
  );
}

function pick<T extends string>(
  value: string | undefined,
  options: Record<T, string>,
  fallback: T,
) {
  return value && Object.hasOwn(options, value) ? (value as T) : fallback;
}

export default async function MediaPage({
  searchParams,
}: {
  searchParams: Promise<{
    art?: string;
    filter?: string;
    q?: string;
    hinweis?: string;
    anzahl?: string;
  }>;
}) {
  const context = await requirePermission("shop:design");
  const { tenant } = context;
  const params = await searchParams;
  const withProducts = allowed(context, "products:read");
  const mayEditProducts = allowed(context, "products:write");
  const kinds = (Object.keys(KINDS) as Kind[]).filter((k) => k !== "artikel" || withProducts);
  const asked = pick<Kind>(params.art, KINDS, "alle");
  const kind: Kind = asked === "artikel" && !withProducts ? "alle" : asked;
  const filter: Filter = kind === "artikel" ? "alle" : pick<Filter>(params.filter, FILTERS, "alle");
  const q = (params.q ?? "").trim().slice(0, 100);

  const entries = await loadEntries(tenant.tenantId, withProducts);
  const media = entries.filter((e) => e.kind === "medien");
  const unused = media.filter((e) => e.uses.length === 0);
  const removable = unused.filter((e) => !e.fresh);
  const total = media.reduce((sum, e) => sum + (e.bytes ?? 0), 0);
  const removableBytes = removable.reduce((sum, e) => sum + (e.bytes ?? 0), 0);

  const needle = q.toLocaleLowerCase("de-DE");
  const matching = entries.filter((e) => {
    if (kind === "artikel" && e.kind !== "artikel") return false;
    if (kind === "design" && e.section !== MEDIA_FOLDERS.theme) return false;
    if (kind === "inhalte" && e.section !== MEDIA_FOLDERS.content) return false;
    if (
      filter !== "alle" &&
      (e.kind !== "medien" || (filter === "ungenutzt") !== (e.uses.length === 0))
    )
      return false;
    if (!needle) return true;
    return `${e.name} ${e.alt}`.toLocaleLowerCase("de-DE").includes(needle);
  });
  const shown = matching.slice(0, SHOWN);

  const query = (next: { art?: Kind; filter?: Filter }) => {
    const p = new URLSearchParams();
    const a = next.art ?? kind;
    const f = next.art === "artikel" ? "alle" : (next.filter ?? filter);
    if (a !== "alle") p.set("art", a);
    if (f !== "alle") p.set("filter", f);
    if (q) p.set("q", q);
    const s = p.toString();
    return s ? `?${s}` : "";
  };
  const back = query({});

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
          Alle Bilder deines Shops an einem Ort: Bilder für Design, Shop-Editor, Seiten und Blog
          {withProducts ? " sowie die Artikelbilder" : ""}. Was du hier hochlädst, kannst du im
          Shop-Editor wählen – und Claude kann es für Entwürfe nutzen.
        </p>

        <MediaUpload />

        <Card className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <dl className="grid grid-cols-3 gap-4 text-sm">
            <div>
              <dt className="text-muted">Bilder</dt>
              <dd className="text-lg font-semibold">{media.length}</dd>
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

        <div className="space-y-3">
          <form role="search" className="flex gap-2" action="/medien">
            {kind !== "alle" ? <input type="hidden" name="art" value={kind} /> : null}
            {filter !== "alle" ? <input type="hidden" name="filter" value={filter} /> : null}
            <label htmlFor="medien-suche" className="sr-only">
              Bilder suchen
            </label>
            <input
              id="medien-suche"
              type="search"
              name="q"
              defaultValue={q}
              placeholder="Name, Alt-Text oder Artikel"
              className="min-h-11 w-full max-w-md rounded-control border border-border bg-surface px-3"
            />
            <Button type="submit" variant="secondary" aria-label="Suchen">
              <Search aria-hidden className="size-4" />
            </Button>
          </form>
          <nav aria-label="Art" className="flex flex-wrap gap-2">
            {kinds.map((key) => (
              <Chip key={key} href={`/medien${query({ art: key })}`} active={kind === key}>
                {KINDS[key]}
              </Chip>
            ))}
          </nav>
          {kind !== "artikel" ? (
            <nav aria-label="Verwendung" className="flex flex-wrap gap-2">
              {(Object.keys(FILTERS) as Filter[]).map((key) => (
                <Chip key={key} href={`/medien${query({ filter: key })}`} active={filter === key}>
                  {FILTERS[key]}
                  {key === "ungenutzt" ? ` (${unused.length})` : null}
                </Chip>
              ))}
            </nav>
          ) : null}
        </div>

        {shown.length === 0 ? (
          <Card>
            <p className="text-sm text-muted">
              {entries.length === 0
                ? "Noch keine Bilder – lade oben die ersten hoch."
                : "Keine Bilder in dieser Auswahl."}
            </p>
          </Card>
        ) : (
          <>
            {matching.length > shown.length ? (
              <p className="text-sm text-muted">
                {shown.length} von {matching.length} Bildern – mit der Suche findest du den Rest.
              </p>
            ) : null}
            <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
              {shown.map((entry) => (
                <MediaCard
                  key={entry.key}
                  entry={entry}
                  back={back}
                  mayEditAlt={entry.kind === "medien" || mayEditProducts}
                />
              ))}
            </ul>
          </>
        )}
      </div>
    </>
  );
}

function Chip({
  href,
  active,
  children,
}: {
  href: string;
  active: boolean;
  children: React.ReactNode;
}) {
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={cn(
        "inline-flex min-h-11 items-center rounded-full border px-4 text-sm",
        active
          ? "border-brand bg-brand-soft font-medium text-brand-text"
          : "border-border bg-surface text-muted hover:text-text",
      )}
    >
      {children}
    </Link>
  );
}

function MediaCard({
  entry,
  back,
  mayEditAlt,
}: {
  entry: Entry;
  back: string;
  mayEditAlt: boolean;
}) {
  const thumb = entry.widths.find((w) => w >= 320) ?? entry.widths.at(-1);
  const unused = entry.kind === "medien" && entry.uses.length === 0;
  const altId = `alt-${entry.key.replace(/[^a-z0-9]/gi, "")}`;
  return (
    <li
      data-medien-bild={entry.kind}
      className="flex flex-col overflow-hidden rounded-card border border-border bg-surface"
    >
      {/* eslint-disable-next-line @next/next/no-img-element -- eigene, schon verkleinerte Datei */}
      <img
        src={`/media/${entry.basePath}-${thumb}.webp`}
        alt={entry.alt}
        loading="lazy"
        className="aspect-video w-full bg-surface-2 object-contain"
      />
      <div className="flex flex-1 flex-col gap-2 p-3 text-sm">
        <div className="flex flex-wrap gap-1">
          {entry.kind === "artikel" ? (
            <Badge>Artikel</Badge>
          ) : unused ? (
            <Badge tone={entry.fresh ? "info" : "warning"}>
              {entry.fresh ? "Neu" : "Ungenutzt"}
            </Badge>
          ) : (
            <Badge tone="brand">Verwendet</Badge>
          )}
          {entry.kind === "medien" ? <Badge>{entry.section}</Badge> : null}
        </div>
        {entry.kind === "artikel" ? (
          <Link
            href={`/artikel/${entry.productId}`}
            className="font-medium underline underline-offset-2"
          >
            {entry.name}
          </Link>
        ) : entry.name ? (
          <p className="font-medium break-words">{entry.name}</p>
        ) : null}
        <p className="text-muted">
          {entry.createdAt.toLocaleDateString("de-DE", { timeZone: "Europe/Berlin" })}
          {entry.bytes !== null ? ` · ${formatBytes(entry.bytes)}` : ""}
          {entry.size ? ` · ${entry.size}` : ` · bis ${entry.widths.at(-1)} px breit`}
        </p>
        {entry.kind === "medien" && !unused ? (
          <ul className="space-y-1">
            {entry.uses.slice(0, 3).map((use, index) => (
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
            {entry.uses.length > 3 ? (
              <li className="text-muted">und {entry.uses.length - 3} weitere</li>
            ) : null}
          </ul>
        ) : null}
        {unused && entry.fresh ? (
          <p className="text-muted">
            Gerade hochgeladen – bleibt 24 Stunden, falls es noch gespeichert wird.
          </p>
        ) : null}
        {mayEditAlt ? (
          <form action={saveAltAction} className="mt-auto space-y-1">
            <input type="hidden" name="kind" value={entry.kind} />
            {entry.kind === "medien" ? (
              <input type="hidden" name="basePath" value={entry.basePath} />
            ) : (
              <input type="hidden" name="imageId" value={entry.imageId} />
            )}
            <input type="hidden" name="back" value={back} />
            <label htmlFor={altId} className="text-muted">
              Alt-Text
            </label>
            <div className="flex gap-2">
              <input
                id={altId}
                name="alt"
                defaultValue={entry.alt}
                maxLength={250}
                placeholder="Was zeigt das Bild?"
                className="min-h-11 w-full min-w-0 rounded-control border border-border bg-surface px-3"
              />
              <Button type="submit" variant="secondary">
                Speichern
              </Button>
            </div>
          </form>
        ) : entry.alt ? (
          <p className="mt-auto text-muted">Alt-Text: {entry.alt}</p>
        ) : null}
        {unused && !entry.fresh ? (
          <form action={deleteMediaAction}>
            <input type="hidden" name="basePath" value={entry.basePath} />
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
