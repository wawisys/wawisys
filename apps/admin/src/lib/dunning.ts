import { dunningLetter, getInvoiceSettings, withTenant, type DunningLetter } from "@wawisys/db";
import { db } from "./db";
import { renderDunningLetter } from "./dunning-pdf";

/** Mahn-PDF zu einer Mahnung der Firma (RLS); null, wenn es sie nicht gibt */
export async function dunningPdf(
  tenantId: string,
  noticeId: string,
  fallbackName: string,
): Promise<{ pdf: Uint8Array; fileName: string; letter: DunningLetter; levels: number } | null> {
  const data = await withTenant(db, tenantId, async (tx) => ({
    letter: await dunningLetter(tx, noticeId, fallbackName),
    settings: await getInvoiceSettings(tx),
  }));
  if (!data.letter) return null;
  const { letter, settings } = data;
  const pdf = await renderDunningLetter(letter, settings.levels);
  const slug = letter.notice.label.replace(/\./g, "").replace(/\s+/g, "-");
  return {
    pdf,
    fileName: `${slug}-Bestellung-${letter.order.number}.pdf`,
    letter,
    levels: settings.levels,
  };
}
