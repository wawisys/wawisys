import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { createInvoice, getInvoiceForOrder, withTenant, type Invoice } from "@wawisys/db";
import { resolveInside } from "@wawisys/media";
import { db } from "./db";
import { renderInvoicePdf } from "./invoice-pdf";
import { STORAGE_ROOT } from "./storage";

/*
 * Rechnung anlegen (Nummer, eingefrorene Daten) und als PDF im Speicher ablegen. Unter
 * `invoices/` – die öffentliche Route /media liefert nur Bilder aus, PDFs nie.
 */

function absolute(invoice: Invoice): string {
  const target = resolveInside(STORAGE_ROOT, invoice.filePath);
  if (!target) throw new Error(`Ungültiger Rechnungspfad ${invoice.filePath}`);
  return target;
}

/** PDF der Rechnung; fehlt die Datei (z. B. Absturz nach dem Anlegen), wird sie neu erzeugt. */
export async function invoicePdf(invoice: Invoice): Promise<Uint8Array> {
  const file = absolute(invoice);
  try {
    return new Uint8Array(await readFile(file));
  } catch {
    const pdf = await renderInvoicePdf(invoice);
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, pdf, { flag: "wx" }).catch((error: NodeJS.ErrnoException) => {
      if (error.code !== "EEXIST") throw error;
    });
    return pdf;
  }
}

/** Rechnung zur Bestellung anlegen (falls noch nicht da) und die PDF schreiben. Wirft InvoiceError. */
export async function issueInvoice(
  tenantId: string,
  orderId: string,
): Promise<{ invoice: Invoice; pdf: Uint8Array }> {
  const invoice = await withTenant(db, tenantId, (tx) => createInvoice(tx, tenantId, orderId));
  return { invoice, pdf: await invoicePdf(invoice) };
}

export async function findInvoice(tenantId: string, orderId: string): Promise<Invoice | null> {
  return withTenant(db, tenantId, (tx) => getInvoiceForOrder(tx, orderId));
}
