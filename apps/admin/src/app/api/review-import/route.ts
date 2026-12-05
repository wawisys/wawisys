import { randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { createJob, withTenant } from "@wawisys/db";
import { detectReviewSource, parseTable, ParseError } from "@wawisys/import";
import { resolveInside } from "@wawisys/media";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { REVIEW_IMPORT, type ReviewImportPayload } from "@/lib/jobs/review-import";
import { allowed, getTenantContext } from "@/lib/session";
import { STORAGE_ROOT, tenantDir } from "@/lib/storage";

const MAX_BYTES = 10 * 1024 * 1024;

/**
 * Bewertungs-Umzug: Datei hochladen (CSV/XLSX, Feld „file“), einlesen, ablegen, Entwurf anlegen –
 * wie der Artikel-Import (api/import). Die Datei liegt im Speicher, ist aber nicht öffentlich
 * (/media liefert nur Bildformate aus) und wird nach dem Import gelöscht.
 */
export async function POST(request: Request) {
  const origin = request.headers.get("origin");
  if (origin && origin !== new URL(env.APP_URL).origin) {
    return Response.json({ error: "Nicht erlaubt." }, { status: 403 });
  }
  const context = await getTenantContext();
  if (!context) return Response.json({ error: "Nicht angemeldet." }, { status: 401 });
  if (!allowed(context, "reviews:write"))
    return Response.json({ error: "Keine Berechtigung." }, { status: 403 });
  const { tenant, session } = context;

  if (Number(request.headers.get("content-length") ?? 0) > MAX_BYTES + 64 * 1024) {
    return Response.json({ error: "Die Datei ist größer als 10 MB." }, { status: 413 });
  }
  const form = await request.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File) || file.size === 0)
    return Response.json({ error: "Keine Datei." }, { status: 400 });
  if (file.size > MAX_BYTES)
    return Response.json({ error: "Die Datei ist größer als 10 MB." }, { status: 413 });

  const buffer = Buffer.from(await file.arrayBuffer());
  let table;
  try {
    table = await parseTable(buffer, file.name);
  } catch (error) {
    if (error instanceof ParseError)
      return Response.json({ error: error.message }, { status: 422 });
    throw error;
  }

  const ext = file.name.toLowerCase().endsWith(".xlsx") ? "xlsx" : "csv";
  const relative = path.posix.join(tenantDir(tenant.tenantId), "imports", `${randomUUID()}.${ext}`);
  const target = resolveInside(STORAGE_ROOT, relative)!;
  await mkdir(path.dirname(target), { recursive: true });
  await writeFile(target, buffer);

  const payload: ReviewImportPayload = {
    file: relative,
    filename: file.name.slice(0, 120),
    headers: table.headers,
    rowCount: table.rows.length,
    sample: table.rows.slice(0, 5),
    source: detectReviewSource(table.headers),
  };
  const job = await withTenant(db, tenant.tenantId, (tx) =>
    createJob(tx, tenant.tenantId, {
      type: REVIEW_IMPORT,
      payload: payload as unknown as Record<string, unknown>,
      userId: session.user.id,
    }),
  );
  return Response.json({ id: job.id }, { status: 201 });
}
