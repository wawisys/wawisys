import { readFile } from "node:fs/promises";
import { notFound } from "next/navigation";
import { getArchivedDocument, withTenant } from "@wawisys/db";
import { resolveInside } from "@wawisys/media";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/session";
import { STORAGE_ROOT } from "@/lib/storage";

/** Original-PDF eines archivierten Belegs (nur angemeldet, nur die eigene Firma – RLS) */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { tenant } = await requirePermission("orders:read");
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const found = await withTenant(db, tenant.tenantId, (tx) => getArchivedDocument(tx, id));
  const relative = found?.document.filePath;
  // Nur Dateien unter archive/<eigene Firma>/
  if (!relative || !relative.startsWith(`archive/${tenant.tenantId}/`)) notFound();
  const file = resolveInside(STORAGE_ROOT, relative);
  if (!file) notFound();
  const pdf = await readFile(file).catch(() => null);
  if (!pdf) notFound();
  const name = found.document.number.replace(/[^A-Za-z0-9._-]+/g, "-");
  return new Response(new Uint8Array(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="${name}.pdf"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
