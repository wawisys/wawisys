import { createHash, randomBytes } from "node:crypto";
import { and, asc, desc, eq, gt, notInArray, sql } from "drizzle-orm";
import type { Tx } from "../client.js";
import {
  mediaAssets,
  productImages,
  products,
  shops,
  themeVersions,
  user,
} from "../schema/index.js";
import {
  resolveTheme,
  themeImages,
  themeDiff,
  themeProblems,
  type ShopTheme,
  type ThemeProblem,
} from "../theme.js";

/*
 * Shop-Design mit Entwurf (Phase G, ENTSCHEIDUNGEN.md Punkt 37). Admin und Claude schreiben nur
 * in den Entwurf; live geht er erst mit publishDraft. Jede Veröffentlichung landet in
 * theme_versions (die letzten 10). Alle Funktionen erwarten withTenant.
 */

export const KEEP_VERSIONS = 10;
/** Einträge im Änderungsverlauf eines Entwurfs */
export const KEEP_DRAFT_LOG = 20;

type HeroImage = NonNullable<ShopTheme["heroImage"]>;
export const PREVIEW_HOURS = 24;

export class DesignError extends Error {
  constructor(
    message: string,
    readonly problems: ThemeProblem[] = [],
  ) {
    super(message);
  }
}

/**
 * Der Entwurf wurde geändert, seit die Person ihn geladen hat (z. B. von Claude) – nichts
 * gespeichert oder veröffentlicht, damit niemand fremde Änderungen ungesehen übernimmt.
 */
export class DraftConflictError extends DesignError {
  constructor(readonly latest: DraftChange | null) {
    super(
      latest
        ? `Der Entwurf wurde inzwischen geändert – von ${latest.by}${latest.fields.length > 0 ? ` (${latest.fields.join(", ")})` : ""}. Bitte die neuen Änderungen ansehen.`
        : "Der Entwurf wurde inzwischen geändert. Bitte die neuen Änderungen ansehen.",
    );
  }
}

/** Ein Eintrag im Verlauf des offenen Entwurfs */
export interface DraftChange {
  /** ISO-Zeitpunkt */
  at: string;
  /** Name der Person bzw. „Claude“ */
  by: string;
  claude: boolean;
  /** Geänderte Bereiche (Bezeichnungen aus themeDiff) */
  fields: string[];
  /** z. B. „Version vom … geladen“ */
  note?: string;
  /** Übernahme eines Entwurfs aus Figma, Claude oder einer Token-Datei (Sprint G5) */
  report?: ImportReport;
}

/** Was bei der Übernahme eines Entwurfs passiert ist – im Admin am Verlauf sichtbar */
export interface ImportReport {
  /** Woher, z. B. „Figma: Herbstkollektion“ oder „Token-Datei tokens.json“ */
  source: string;
  applied: string[];
  adjusted: string[];
  unsupported: string[];
}

/**
 * Stand des Entwurfs beim Laden – mitgeschickt beim Speichern und Veröffentlichen. undefined =
 * nicht prüfen (Claude), null = es gab keinen Entwurf.
 */
export type DraftStamp = Date | null | undefined;

export interface ThemeVersion {
  id: string;
  publishedAt: Date;
  publishedBy: string | null;
  /** Der Entwurf kam (auch) von Claude */
  byClaude: boolean;
  theme: ShopTheme;
}

export interface ShopDesign {
  shopId: string;
  slug: string;
  live: ShopTheme;
  /** null = kein offener Entwurf */
  draft: ShopTheme | null;
  draftUpdatedAt: Date | null;
  draftByClaude: boolean;
  /** Neueste Änderung zuerst */
  draftLog: DraftChange[];
  versions: ThemeVersion[];
}

const json = (theme: ShopTheme) => theme as unknown as Record<string, unknown>;

export async function getDesign(tx: Tx): Promise<ShopDesign | null> {
  const [shop] = await tx.select().from(shops);
  if (!shop) return null;
  const versions = await tx
    .select({
      id: themeVersions.id,
      publishedAt: themeVersions.publishedAt,
      publishedBy: user.name,
      byClaude: themeVersions.byClaude,
      theme: themeVersions.theme,
    })
    .from(themeVersions)
    .leftJoin(user, eq(user.id, themeVersions.publishedBy))
    .where(eq(themeVersions.shopId, shop.id))
    .orderBy(desc(themeVersions.publishedAt));
  return {
    shopId: shop.id,
    slug: shop.slug,
    live: resolveTheme(shop.themeSettings),
    draft: shop.themeDraft ? resolveTheme(shop.themeDraft) : null,
    draftUpdatedAt: shop.themeDraftUpdatedAt,
    draftByClaude: shop.themeDraftByClaude,
    draftLog: [...(shop.themeDraftLog as unknown as DraftChange[])].reverse(),
    versions: versions.map((v) => ({ ...v, theme: resolveTheme(v.theme) })),
  };
}

function assertReadable(theme: ShopTheme) {
  const problems = themeProblems(theme);
  if (problems.length > 0) {
    throw new DesignError(problems.map((p) => p.message).join(" "), problems);
  }
}

/** Shop sperren und prüfen, ob der Entwurf noch der ist, den die Person gesehen hat */
async function lockShop(tx: Tx, shopId: string, expected: DraftStamp) {
  const [shop] = await tx.select().from(shops).where(eq(shops.id, shopId)).for("update");
  if (!shop) throw new DesignError("Kein Shop gefunden.");
  const log = shop.themeDraftLog as unknown as DraftChange[];
  if (
    expected !== undefined &&
    (expected?.getTime() ?? null) !== (shop.themeDraftUpdatedAt?.getTime() ?? null)
  ) {
    throw new DraftConflictError(log.at(-1) ?? null);
  }
  return { shop, log };
}

const appendLog = (log: DraftChange[], entry: DraftChange) =>
  [...log, entry].slice(-KEEP_DRAFT_LOG) as unknown as Record<string, unknown>[];

/**
 * Entwurf speichern (vollständiges Theme). Live bleibt unverändert. Hat Claude einmal am Entwurf
 * gearbeitet, bleibt die Markierung bis zum Veröffentlichen oder Verwerfen. Jede Änderung kommt
 * mit Person und geänderten Bereichen in den Verlauf.
 */
export async function saveDraft(
  tx: Tx,
  shopId: string,
  theme: ShopTheme,
  options: {
    byClaude?: boolean;
    by?: string;
    expected?: DraftStamp;
    note?: string;
    report?: ImportReport;
  } = {},
): Promise<ShopTheme> {
  const resolved = resolveTheme(theme);
  assertReadable(resolved);
  const { shop, log } = await lockShop(tx, shopId, options.expected);
  const before = resolveTheme(shop.themeDraft ?? shop.themeSettings);
  const fields = themeDiff(before, resolved);
  const now = new Date();
  await tx
    .update(shops)
    .set({
      themeDraft: json(resolved),
      themeDraftUpdatedAt: now,
      ...(options.byClaude ? { themeDraftByClaude: true } : {}),
      ...(fields.length > 0 || !shop.themeDraft || options.report
        ? {
            themeDraftLog: appendLog(log, {
              at: now.toISOString(),
              by: options.byClaude ? "Claude" : (options.by ?? "Unbekannt"),
              claude: Boolean(options.byClaude),
              fields,
              ...(options.note ? { note: options.note } : {}),
              ...(options.report ? { report: options.report } : {}),
            }),
          }
        : {}),
    })
    .where(eq(shops.id, shopId));
  return resolved;
}

/** Entwurf verwerfen – auch der Vorschau-Link endet */
export async function discardDraft(tx: Tx, shopId: string): Promise<void> {
  await tx
    .update(shops)
    .set({
      themeDraft: null,
      themeDraftUpdatedAt: null,
      themeDraftByClaude: false,
      themeDraftLog: [],
      previewTokenHash: null,
      previewExpiresAt: null,
    })
    .where(eq(shops.id, shopId));
}

/**
 * Entwurf veröffentlichen: wird live, als Version abgelegt, Entwurf und Vorschau-Link enden.
 * Gibt es noch keine Version, wird vorher das bisherige Live-Design als erste abgelegt – so geht
 * „zurück“ auch nach der ersten Veröffentlichung. Gibt die Bannerbilder zurück, die danach in
 * keinem Design mehr vorkommen (zum Löschen im Speicher). Mit `expected` nur, wenn der Entwurf
 * noch der ist, den die Person gesehen hat (sonst DraftConflictError).
 */
export async function publishDraft(
  tx: Tx,
  input: { tenantId: string; shopId: string; userId: string; expected?: DraftStamp },
): Promise<{ theme: ShopTheme; unusedImages: HeroImage[] }> {
  const { shop } = await lockShop(tx, input.shopId, input.expected);
  if (!shop.themeDraft) throw new DesignError("Es gibt keinen Entwurf zum Veröffentlichen.");
  const theme = resolveTheme(shop.themeDraft);
  assertReadable(theme);

  const [anyVersion] = await tx
    .select({ id: themeVersions.id })
    .from(themeVersions)
    .where(eq(themeVersions.shopId, shop.id))
    .limit(1);
  if (!anyVersion) {
    await tx.insert(themeVersions).values({
      tenantId: input.tenantId,
      shopId: shop.id,
      theme: json(resolveTheme(shop.themeSettings)),
      // Sicher vor der neuen Version (now() der Datenbank): Die Zeit aus der App kann der Uhr
      // der Datenbank leicht voraus sein, dann kippte sonst die Reihenfolge der Versionen
      publishedAt: sql`least(${(shop.updatedAt ?? shop.createdAt).toISOString()}::timestamptz, now() - interval '1 millisecond')`,
    });
  }
  await tx.insert(themeVersions).values({
    tenantId: input.tenantId,
    shopId: shop.id,
    theme: json(theme),
    publishedBy: input.userId,
    byClaude: shop.themeDraftByClaude,
  });
  await tx
    .update(shops)
    .set({
      themeSettings: json(theme),
      themeDraft: null,
      themeDraftUpdatedAt: null,
      themeDraftByClaude: false,
      themeDraftLog: [],
      previewTokenHash: null,
      previewExpiresAt: null,
      updatedAt: new Date(),
    })
    .where(eq(shops.id, shop.id));

  // Nur die letzten KEEP_VERSIONS behalten
  const keep = await tx
    .select({ id: themeVersions.id })
    .from(themeVersions)
    .where(eq(themeVersions.shopId, shop.id))
    .orderBy(desc(themeVersions.publishedAt))
    .limit(KEEP_VERSIONS);
  const dropped = await tx
    .delete(themeVersions)
    .where(
      and(
        eq(themeVersions.shopId, shop.id),
        notInArray(
          themeVersions.id,
          keep.map((k) => k.id),
        ),
      ),
    )
    .returning({ theme: themeVersions.theme });

  const remaining = await tx
    .select({ theme: themeVersions.theme })
    .from(themeVersions)
    .where(eq(themeVersions.shopId, shop.id));
  const used = new Set(
    [theme, ...remaining.map((r) => resolveTheme(r.theme))].flatMap((t) =>
      themeImages(t).map((i) => i.basePath),
    ),
  );
  const before = [resolveTheme(shop.themeSettings), ...dropped.map((d) => resolveTheme(d.theme))];
  const unused = new Map<string, HeroImage>();
  for (const image of before.flatMap(themeImages)) {
    if (!used.has(image.basePath)) unused.set(image.basePath, image);
  }
  const unusedImages = [...unused.values()];
  return { theme, unusedImages };
}

/** Eine frühere Version in den Entwurf laden – veröffentlicht wird sie wie jeder Entwurf */
export async function restoreVersion(
  tx: Tx,
  shopId: string,
  versionId: string,
  by = "Unbekannt",
): Promise<void> {
  const [version] = await tx
    .select()
    .from(themeVersions)
    .where(and(eq(themeVersions.id, versionId), eq(themeVersions.shopId, shopId)));
  if (!version) throw new DesignError("Diese Version gibt es nicht mehr.");
  const { shop, log } = await lockShop(tx, shopId, undefined);
  const now = new Date();
  const day = new Intl.DateTimeFormat("de-DE", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Europe/Berlin",
  }).format(version.publishedAt);
  await tx
    .update(shops)
    .set({
      themeDraft: version.theme,
      themeDraftUpdatedAt: now,
      themeDraftByClaude: version.byClaude,
      themeDraftLog: appendLog(log, {
        at: now.toISOString(),
        by,
        claude: false,
        fields: themeDiff(
          resolveTheme(shop.themeDraft ?? shop.themeSettings),
          resolveTheme(version.theme),
        ),
        note: `Version vom ${day} geladen`,
      }),
    })
    .where(eq(shops.id, shopId));
}

const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

/** Neuer Vorschau-Link (der alte endet). Klartext nur für den Link, gespeichert wird der Hash. */
export async function createPreviewToken(tx: Tx, shopId: string, now = new Date()) {
  const [shop] = await tx
    .select({ draft: shops.themeDraft })
    .from(shops)
    .where(eq(shops.id, shopId));
  if (!shop?.draft)
    throw new DesignError("Erst einen Entwurf speichern, dann gibt es eine Vorschau.");
  const token = randomBytes(24).toString("base64url");
  const expiresAt = new Date(now.getTime() + PREVIEW_HOURS * 3_600_000);
  await tx
    .update(shops)
    .set({ previewTokenHash: hashToken(token), previewExpiresAt: expiresAt })
    .where(eq(shops.id, shopId));
  return { token, expiresAt };
}

/** Entwurf für die Vorschau, wenn das Token passt und gilt – sonst null (dann zeigt der Shop live) */
export async function previewTheme(
  tx: Tx,
  shopId: string,
  token: string,
  now = new Date(),
): Promise<ShopTheme | null> {
  if (!/^[A-Za-z0-9_-]{20,64}$/.test(token)) return null;
  const [shop] = await tx
    .select({ draft: shops.themeDraft })
    .from(shops)
    .where(
      and(
        eq(shops.id, shopId),
        eq(shops.previewTokenHash, hashToken(token)),
        gt(shops.previewExpiresAt, now),
      ),
    );
  return shop?.draft ? resolveTheme(shop.draft) : null;
}

/** Bilder, die ein Design noch nutzt – vor dem Löschen eines ersetzten Bannerbilds prüfen */
export async function themeImageInUse(tx: Tx, shopId: string, basePath: string): Promise<boolean> {
  const [shop] = await tx
    .select({ live: shops.themeSettings, draft: shops.themeDraft })
    .from(shops)
    .where(eq(shops.id, shopId));
  const versions = await tx
    .select({ theme: themeVersions.theme })
    .from(themeVersions)
    .where(eq(themeVersions.shopId, shopId));
  return [shop?.live, shop?.draft, ...versions.map((v) => v.theme)]
    .filter(Boolean)
    .some((t) => themeImages(resolveTheme(t)).some((i) => i.basePath === basePath));
}

export interface DesignImage {
  /** Kennung für Claude: „banner-<hex>“ (Bannerbild eines Designs), „medien-<hex>“ (Medienbibliothek) oder „artikel-<uuid>“ */
  id: string;
  label: string;
  image: HeroImage;
}

/**
 * Bilder, aus denen Claude das Bannerbild wählt (ENTSCHEIDUNGEN.md Punkt 37: nur vorhandene):
 * Bannerbilder aus Live, Entwurf und Versionen, Bilder der Medienbibliothek sowie das erste Bild
 * jedes aktiven Artikels.
 */
export async function designImages(tx: Tx, shopId: string, limit = 60): Promise<DesignImage[]> {
  const [shop] = await tx
    .select({ live: shops.themeSettings, draft: shops.themeDraft })
    .from(shops)
    .where(eq(shops.id, shopId));
  const versions = await tx
    .select({ theme: themeVersions.theme })
    .from(themeVersions)
    .where(eq(themeVersions.shopId, shopId))
    .orderBy(desc(themeVersions.publishedAt));
  const result: DesignImage[] = [];
  const seen = new Set<string>();
  const sources: [unknown, string][] = [
    [shop?.draft, "Bannerbild im Entwurf"],
    [shop?.live, "Bannerbild im Shop"],
    ...versions.map((v): [unknown, string] => [v.theme, "Bannerbild einer früheren Version"]),
  ];
  for (const [raw, label] of sources) {
    for (const image of raw ? themeImages(resolveTheme(raw)) : []) {
      if (seen.has(image.basePath)) continue;
      seen.add(image.basePath);
      result.push({ id: `banner-${image.basePath.split("/").at(-1)}`, label, image });
    }
  }
  // Medienbibliothek: hochgeladene Bilder mit bekannten Maßen
  const library = await tx
    .select()
    .from(mediaAssets)
    .orderBy(desc(mediaAssets.createdAt))
    .limit(200);
  for (const asset of library) {
    if (seen.has(asset.basePath) || !asset.width || !asset.height || asset.widths.length === 0)
      continue;
    seen.add(asset.basePath);
    result.push({
      id: `medien-${asset.basePath.split("/").at(-1)}`,
      label: asset.name ? `Bild „${asset.name}“ aus den Medien` : "Bild aus den Medien",
      image: {
        basePath: asset.basePath,
        widths: asset.widths,
        width: asset.width,
        height: asset.height,
      },
    });
  }
  const rows = await tx
    .selectDistinctOn([productImages.productId], {
      id: productImages.id,
      title: products.title,
      basePath: productImages.basePath,
      widths: productImages.widths,
      width: productImages.width,
      height: productImages.height,
    })
    .from(productImages)
    .innerJoin(products, eq(products.id, productImages.productId))
    .where(eq(products.active, true))
    .orderBy(productImages.productId, asc(productImages.position), asc(productImages.createdAt))
    .limit(limit);
  for (const row of rows) {
    result.push({
      id: `artikel-${row.id}`,
      label: `Artikelbild „${row.title}“`,
      image: { basePath: row.basePath, widths: row.widths, width: row.width, height: row.height },
    });
  }
  return result;
}
