"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { setRemnantExcluded, withTenant } from "@wawisys/db";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/session";

/* Reiter „Restposten“ (Sprint M15): „Nie als Restposten“ setzen und aufheben (products:write) */

const schema = z.object({
  productId: z.uuid({ error: "Artikel nicht gefunden." }),
  excluded: z.enum(["ja", "nein"], { error: "Ungültige Eingabe." }),
});

export async function excludeRemnantAction(form: FormData): Promise<void> {
  const { tenant } = await requirePermission("products:write");
  const parsed = schema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return;
  await withTenant(db, tenant.tenantId, (tx) =>
    setRemnantExcluded(tx, parsed.data.productId, parsed.data.excluded === "ja"),
  );
  revalidatePath("/automat/restposten");
  revalidatePath(`/artikel/${parsed.data.productId}`);
}
