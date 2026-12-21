import {
  addProductImage,
  countProductImages,
  createCustomer,
  eq,
  findImportRef,
  findVariantsBySkus,
  finishJob,
  getImportSource,
  getProduct,
  MAX_IMAGES_PER_PRODUCT,
  saveImportRef,
  saveRedirect,
  saveSetBySkus,
  schema,
  SetError,
  sql,
  updateImportSource,
  updateJobProgress,
  updateProductImage,
  withTenant,
  type ClaimedJob,
} from "@wawisys/db";
import { ImageError, MAX_UPLOAD_BYTES, storeImage } from "@wawisys/media";
import { applyGroup } from "@wawisys/import";
import { db } from "../db";
import { openSource, SourceError, type SourceSession } from "../importers";
import { safeFetch } from "../safe-fetch";
import { productImageDir, STORAGE_ROOT } from "../storage";

/*
 * Umzug aus einem anderen Shopsystem (Sprint E1/E2, ENTSCHEIDUNGEN.md, Punkte 23 und 24).
 * Zwei Modi:
 * - „dryrun“ (Probelauf): liest alles, prüft, schreibt nichts – Bericht mit Zahlen und Fehlern.
 * - „import“: Artikel per SKU anlegen oder aktualisieren (Bestand als Zielwert), Bilder,
 *   Kunden, Weiterleitungen alter Adressen. Wiederholbar: ein zweiter Lauf ist der Abgleich
 *   bis zum Umzugstag (Zuordnungen in import_refs, nichts doppelt).
 */

export const SHOP_IMPORT_JOB = "shop_import";
const MAX_LISTED = 200;

export interface ImportReport {
  provider: string;
  mode: "dryrun" | "import";
  shop: string;
  startedAt: string;
  finishedAt?: string;
  products: { total: number; created: number; updated: number; failed: number };
  /** Sets (Phase J); fehlt bei Berichten von vor den Sets */
  sets?: { total: number; incomplete: number };
  images: { added: number; skipped: number; failed: number };
  customers: { created: number; existing: number; skipped: number; error?: string };
  redirects: number;
  warnings: string[];
  errors: string[];
}

async function downloadImage(session: SourceSession, raw: string): Promise<Buffer> {
  const url = new URL(raw);
  if (!session.imageAllowed(url)) throw new ImageError("Bild liegt nicht beim Quellshop.");
  // Bilder auf beliebigen Hosts (Billbee verweist auf die angebundenen Shops): interne Ziele sperren
  if (session.imageCheck) await session.imageCheck(url);
  const res = await safeFetch(url, {
    // Warenwirtschaften wie weclapp liefern Bilder nur mit Zugang
    headers: session.imageHeaders ?? {},
    redirect: "error",
    signal: AbortSignal.timeout(30_000),
  });
  if (!res.ok) throw new ImageError(`Bild nicht ladbar (${res.status}).`);
  if (Number(res.headers.get("content-length") ?? 0) > MAX_UPLOAD_BYTES) {
    throw new ImageError("Bild größer als 10 MB.");
  }
  const body = Buffer.from(await res.arrayBuffer());
  if (body.length > MAX_UPLOAD_BYTES) throw new ImageError("Bild größer als 10 MB.");
  return body;
}

export async function runShopImport(job: ClaimedJob): Promise<void> {
  const { mode, provider } = job.payload as { mode: "dryrun" | "import"; provider: string };
  const tenantId = job.tenantId;
  const source = await withTenant(db, tenantId, (tx) => getImportSource(tx, provider));
  if (!source) throw new Error(`Keine Verbindung zu ${provider}.`);
  const settings = source.settings;
  const report: ImportReport = {
    provider,
    mode,
    shop: source.shopDomain,
    startedAt: new Date().toISOString(),
    products: { total: 0, created: 0, updated: 0, failed: 0 },
    sets: { total: 0, incomplete: 0 },
    images: { added: 0, skipped: 0, failed: 0 },
    customers: { created: 0, existing: 0, skipped: 0 },
    redirects: 0,
    warnings: [],
    errors: [],
  };
  const warn = (message: string) => {
    if (report.warnings.length < MAX_LISTED) report.warnings.push(message);
  };
  const fail = (message: string) => {
    if (report.errors.length < MAX_LISTED) report.errors.push(message);
  };
  const save = (final: boolean) =>
    withTenant(db, tenantId, async (tx) => {
      if (final) report.finishedAt = new Date().toISOString();
      await updateImportSource(tx, source.id, {
        lastReport: report as unknown as Record<string, unknown>,
        lastRunAt: new Date(),
      });
      if (final) {
        await finishJob(tx, job.id, {
          status: "done",
          result: report as unknown as Record<string, unknown>,
        });
      } else {
        await updateJobProgress(tx, job.id, {
          processed: report.products.created + report.products.updated + report.products.failed,
          total: report.products.total,
        });
      }
    });

  let session: SourceSession;
  try {
    session = await openSource(source);
  } catch (error) {
    fail(error instanceof Error ? error.message : String(error));
    await save(true);
    return;
  }
  report.products.total = session.productsTotal;
  if (session.currency !== "EUR") {
    fail(`Der Shop rechnet in ${session.currency}; wawisys kennt nur Euro. Preise bitte prüfen.`);
  }
  const [tenant] = await withTenant(db, tenantId, (tx) =>
    tx.select({ taxMode: schema.tenants.taxMode }).from(schema.tenants),
  );
  const ctx = {
    tenantId,
    smallBusiness: tenant?.taxMode === "small_business",
    userId: job.createdBy,
    filename: source.provider,
  };

  // ------------------------------------------------------------ Artikel
  const seenSkus = new Set<string>();
  // Sets (J): Quell-ID → SKU aller Varianten, Sets erst am Ende auflösen
  const refToSku = new Map<string, string>();
  const pendingSets: {
    productId: string;
    title: string;
    components: { ref: string; quantity: number }[];
  }[] = [];
  try {
    for await (const page of session.products(settings)) {
      for (const item of page) {
        item.warnings.forEach(warn);
        const group = item.group;
        // Doppelte SKUs im Quellshop: die zweite bekommt die Artikel-ID der Quelle angehängt
        for (const v of group.variants) {
          if (seenSkus.has(v.sku)) {
            const renamed = `${v.sku}-${group.key}`;
            warn(`SKU ${v.sku} kommt mehrfach vor; „${group.title}“ bekommt ${renamed}.`);
            for (const image of item.images) {
              if (image.variantSku === v.sku) image.variantSku = renamed;
            }
            for (const [ref, sku] of Object.entries(item.variantRefs ?? {}))
              if (sku === v.sku) item.variantRefs![ref] = renamed;
            v.sku = renamed;
          }
          seenSkus.add(v.sku);
        }
        for (const [ref, sku] of Object.entries(item.variantRefs ?? {})) refToSku.set(ref, sku);
        const isSet = (item.setComponents?.length ?? 0) > 0;
        if (isSet) {
          report.sets!.total++;
          // Ein Set hat keinen eigenen Bestand
          for (const v of group.variants) v.stock = null;
        }
        if (group.variants.length === 0) {
          report.products.failed++;
          fail(`„${group.title}“: keine übernehmbare Variante.`);
          continue;
        }
        if (group.variants.some((v) => v.priceGross === null)) {
          report.products.failed++;
          fail(`„${group.title}“: Preis fehlt oder ist ungültig.`);
          continue;
        }

        if (mode === "dryrun") {
          const existing = await withTenant(db, tenantId, (tx) =>
            findVariantsBySkus(
              tx,
              group.variants.map((v) => v.sku),
            ),
          );
          if (existing.length > 0) report.products.updated++;
          else report.products.created++;
          report.images.added += item.images.length;
          continue;
        }

        let productId: string;
        try {
          const result = await withTenant(db, tenantId, async (tx) => {
            const applied = await applyGroup(tx, group, ctx);
            await saveImportRef(tx, tenantId, {
              provider,
              kind: "product",
              externalId: group.key,
              internalId: applied.productId,
            });
            // Alte Adressen → neue Produkt- bzw. Kategorieseite
            const [row] = await tx
              .select({ slug: schema.products.slug, categoryId: schema.products.categoryId })
              .from(schema.products)
              .where(eq(schema.products.id, applied.productId));
            for (const fromPath of item.oldPaths) {
              await saveRedirect(tx, tenantId, {
                fromPath,
                toPath: `/produkt/${row!.slug}`,
                source: provider,
              });
            }
            if (item.categoryOldPaths.length && row!.categoryId) {
              const [category] = await tx
                .select({ slug: schema.categories.slug })
                .from(schema.categories)
                .where(eq(schema.categories.id, row!.categoryId));
              for (const fromPath of category ? item.categoryOldPaths : []) {
                await saveRedirect(tx, tenantId, {
                  fromPath,
                  toPath: `/kategorie/${category!.slug}`,
                  source: provider,
                });
              }
            }
            return applied;
          });
          productId = result.productId;
          report.products[result.outcome]++;
          if (isSet)
            pendingSets.push({
              productId,
              title: group.title ?? "",
              components: item.setComponents!,
            });
        } catch (error) {
          report.products.failed++;
          fail(`„${group.title}“: ${error instanceof Error ? error.message : String(error)}`);
          continue;
        }

        // Bilder: nur neue (Zuordnung je Quell-Bild), höchstens so viele wie erlaubt;
        // Variantenbilder werden ihrer Variante zugeordnet
        for (const image of item.images) {
          const known = await withTenant(db, tenantId, (tx) =>
            findImportRef(tx, provider, "image", image.id),
          );
          if (known) {
            report.images.skipped++;
            continue;
          }
          try {
            const count = await withTenant(db, tenantId, (tx) => countProductImages(tx, productId));
            if (count >= MAX_IMAGES_PER_PRODUCT) {
              report.images.skipped++;
              continue;
            }
            const stored = await storeImage(
              STORAGE_ROOT,
              productImageDir(tenantId, productId),
              await downloadImage(session, image.url),
            );
            await withTenant(db, tenantId, async (tx) => {
              const added = await addProductImage(tx, tenantId, { productId, ...stored });
              const variantId = image.variantSku
                ? (await getProduct(tx, productId))?.variants.find(
                    (v) => v.sku === image.variantSku,
                  )?.id
                : undefined;
              if (image.alt || variantId) {
                await updateProductImage(tx, added.id, {
                  ...(image.alt ? { alt: image.alt.slice(0, 200) } : {}),
                  ...(variantId ? { variantId } : {}),
                });
              }
              await saveImportRef(tx, tenantId, {
                provider,
                kind: "image",
                externalId: image.id,
                internalId: added.id,
              });
            });
            report.images.added++;
          } catch (error) {
            report.images.failed++;
            warn(`Bild zu „${group.title}“: ${error instanceof Error ? error.message : error}`);
          }
        }
      }
      await save(false);
    }
  } catch (error) {
    // Quelle bricht mitten im Lauf ab (Netz, Zugang entzogen): Bericht mit dem, was geschafft ist
    if (!(error instanceof SourceError)) throw error;
    fail(error.message);
  }

  session.notices.forEach(warn);

  // ------------------------------------------------------------ Sets (J)
  // Jetzt sind alle Artikel da; fehlt ein Inhalt, bleibt das Set leer (nicht bestellbar)
  for (const set of pendingSets) {
    const missingRefs = set.components.filter((c) => !refToSku.has(c.ref));
    try {
      const { missing } = await withTenant(db, tenantId, (tx) =>
        saveSetBySkus(
          tx,
          tenantId,
          set.productId,
          missingRefs.length
            ? []
            : set.components.map((c) => ({ sku: refToSku.get(c.ref)!, quantity: c.quantity })),
        ),
      );
      if (missingRefs.length || missing.length) {
        report.sets!.incomplete++;
        warn(
          `Set „${set.title}“: ${missingRefs.length + missing.length} Inhalt(e) nicht übernommen – Set ohne Inhalt, bitte im Artikel ergänzen.`,
        );
      }
    } catch (error) {
      report.sets!.incomplete++;
      if (!(error instanceof SetError)) throw error;
      warn(`Set „${set.title}“: ${error.message}`);
    }
  }

  // ------------------------------------------------------------ Kunden
  if (settings.importCustomers) {
    try {
      for await (const page of session.customers()) {
        for (const { externalId, input } of page) {
          if (!input) {
            report.customers.skipped++;
            continue;
          }
          if (mode === "dryrun") {
            report.customers.created++;
            continue;
          }
          await withTenant(db, tenantId, async (tx) => {
            // Vorhandene Kunden (gleiche E-Mail) nicht überschreiben
            const [existing] = await tx
              .select({ id: schema.customers.id })
              .from(schema.customers)
              .where(eq(schema.customers.email, input.email!));
            if (existing) {
              report.customers.existing++;
              return;
            }
            const created = await createCustomer(tx, tenantId, input);
            await saveImportRef(tx, tenantId, {
              provider,
              kind: "customer",
              externalId,
              internalId: created.id,
            });
            report.customers.created++;
          });
        }
      }
    } catch (error) {
      if (!(error instanceof SourceError)) throw error;
      report.customers.error = error.message;
    }
  }

  // ------------------------------------------------------------ Feste Weiterleitungen
  if (mode === "import") {
    await withTenant(db, tenantId, async (tx) => {
      for (const [fromPath, toPath] of session.staticRedirects) {
        await saveRedirect(tx, tenantId, { fromPath, toPath, source: provider });
      }
      const [row] = await tx
        .select({ n: sql<number>`count(*)::int` })
        .from(schema.redirects)
        .where(eq(schema.redirects.source, provider));
      report.redirects = row?.n ?? 0;
    });
  }
  await save(true);
}
