"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { LEGAL_PAGE_KINDS, saveLegalPage, withTenant } from "@wawisys/db";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/session";

export interface LegalState {
  error?: string;
  saved?: boolean;
  values?: { content: string };
}

const schema = z.object({
  kind: z.enum(LEGAL_PAGE_KINDS),
  content: z.string().max(100_000, "Der Text ist zu lang (höchstens 100.000 Zeichen)."),
});

export async function saveLegalAction(_prev: LegalState, form: FormData): Promise<LegalState> {
  const { tenant } = await requirePermission("settings:write");
  const parsed = schema.safeParse({ kind: form.get("kind"), content: form.get("content") ?? "" });
  const content = String(form.get("content") ?? "");
  if (!parsed.success) return { error: parsed.error.issues[0]!.message, values: { content } };
  await withTenant(db, tenant.tenantId, (tx) =>
    saveLegalPage(
      tx,
      tenant.tenantId,
      parsed.data.kind,
      parsed.data.content.replace(/\r\n/g, "\n"),
    ),
  );
  revalidatePath("/einstellungen/rechtstexte");
  revalidatePath("/einstellungen/livegang");
  return { saved: true, values: { content: parsed.data.content } };
}
