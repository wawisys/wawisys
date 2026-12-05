import { readFile } from "node:fs/promises";
import path from "node:path";
import { getInvoiceForOrder, getOrderByToken, withTenant } from "@wawisys/db";
import { resolveInside } from "@wawisys/media/read";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { getFront } from "@/lib/front";

/* Rechnung für den Kunden – wie die Statusseite nur mit dem geheimen Link aus der Mail. */

const ROOT = path.resolve(env.STORAGE_DIR);
const notFound = () => new Response("Nicht gefunden", { status: 404 });

type Params = { params: Promise<{ key: string; token: string }> };

export async function GET(_request: Request, { params }: Params) {
  const { key, token } = await params;
  const front = await getFront(key);
  if (!front || !/^[A-Za-z0-9_-]{20,64}$/.test(token)) return notFound();
  const invoice = await withTenant(db, front.shop.tenantId, async (tx) => {
    const order = await getOrderByToken(tx, front.shop.shopId, token);
    return order ? getInvoiceForOrder(tx, order.id) : null;
  });
  const file = invoice ? resolveInside(ROOT, invoice.filePath) : null;
  if (!invoice || !file) return notFound();
  let body: Buffer;
  try {
    body = await readFile(file);
  } catch {
    // Die Admin-App schreibt die Datei; selten noch nicht fertig
    return new Response("Die Rechnung wird gerade erstellt. Bitte gleich noch einmal versuchen.", {
      status: 404,
    });
  }
  return new Response(new Uint8Array(body), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="Rechnung-${invoice.displayNumber}.pdf"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      "X-Robots-Tag": "noindex",
    },
  });
}
