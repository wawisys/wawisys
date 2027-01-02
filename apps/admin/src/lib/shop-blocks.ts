import {
  blockTtl,
  claimAppBlock,
  dueAppBlocks,
  readAppBlock,
  saveAppBlock,
  withTenant,
  type AppBlockContent,
  type AppBlockJob,
} from "@wawisys/db";
import { signAppSession } from "./app-session";
import { db } from "./db";
import { env } from "./env";
import { limitsOf } from "./plan";
import { safeFetch } from "./safe-fetch";
import { open } from "./secret-box";

/*
 * Blöcke von Apps für den Shop holen (Sprint F3). Läuft neben den Jobs her, damit eine langsame App
 * weder Mails noch den Shop aufhält: wenige Abrufe zugleich, kurze Frist, keine Weiterleitungen.
 * Die App erfährt nur, um welchen Artikel es geht – nichts über Besucher.
 */

const PARALLEL = 4;
const TIMEOUT_MS = 4_000;

type Result = { content: AppBlockContent | null; ttl: number } | { error: string };

/** Adresse des Blocks mit dem Artikel, zu dem er gehört */
export function blockRequestUrl(job: Pick<AppBlockJob, "blockUrl" | "position" | "product">) {
  const url = new URL(job.blockUrl);
  url.searchParams.set("position", job.position);
  url.searchParams.set("product_id", job.product.id);
  url.searchParams.set("slug", job.product.slug);
  url.searchParams.set("title", job.product.title);
  for (const sku of job.product.skus) url.searchParams.append("sku", sku);
  return url;
}

async function load(job: AppBlockJob, tenantId: string): Promise<Result> {
  const token = signAppSession(
    open(job.sessionSecretEncrypted, "custom_app_installations.session_secret_encrypted", tenantId),
    {
      issuer: new URL(env.APP_URL).origin,
      clientId: job.clientId,
      subject: "shop",
      tenantId,
      installationId: job.installationId,
    },
  );
  let response: Response;
  let body: string;
  try {
    response = await safeFetch(blockRequestUrl(job), {
      headers: { Accept: "application/json", Authorization: `Bearer ${token}` },
      redirect: "error",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    body = response.status === 200 ? await response.text() : "";
  } catch (error) {
    const timeout = error instanceof Error && error.name === "TimeoutError";
    return { error: timeout ? "Keine Antwort innerhalb von 4 Sekunden." : "Nicht erreichbar." };
  }
  const ttl = blockTtl(response.headers.get("cache-control"));
  if (response.status === 204) return { content: null, ttl };
  if (response.status !== 200) return { error: `Antwort mit Status ${response.status}.` };
  const content = readAppBlock(body, job.blockUrl);
  return typeof content === "string" ? { error: content } : { content, ttl };
}

/** Vorgemerkte Blöcke holen; gibt zurück, wie viele bearbeitet wurden */
export async function runShopBlocks(): Promise<number> {
  const due = await dueAppBlocks(db);
  const plans = new Map<string, Promise<boolean>>();
  const hasApi = (tenantId: string) => {
    let plan = plans.get(tenantId);
    if (!plan) {
      plan = limitsOf(tenantId).then((l) => l.limits.api);
      plans.set(tenantId, plan);
    }
    return plan;
  };
  const queue = [...due];
  async function work(): Promise<void> {
    for (let next = queue.shift(); next; next = queue.shift()) {
      const { id, tenantId } = next;
      try {
        const job = await withTenant(db, tenantId, (tx) => claimAppBlock(tx, id));
        // Eigene Apps gibt es ab dem Tarif Shop – nach einem Downgrade ruhen sie
        if (!job || !(await hasApi(tenantId))) continue;
        const result = await load(job, tenantId);
        await withTenant(db, tenantId, (tx) => saveAppBlock(tx, id, result));
      } catch (error) {
        console.error("[bloecke]", id, error instanceof Error ? error.message : error);
      }
    }
  }
  await Promise.all(Array.from({ length: PARALLEL }, work));
  return due.length;
}
