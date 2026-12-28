"use server";

import { revalidatePath } from "next/cache";
import { setShopIndexing, setShopLive, withTenant } from "@wawisys/db";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/session";

export interface LiveState {
  error?: string;
}

/** Shop öffnen (prüft die Pflichtpunkte erneut auf dem Server) oder zurück in den Entwurf */
export async function setLiveAction(_prev: LiveState, form: FormData): Promise<LiveState> {
  const { tenant } = await requirePermission("shop:publish");
  const live = form.get("live") === "true";
  const open = await withTenant(db, tenant.tenantId, (tx) => setShopLive(tx, live));
  if (open) return { error: `Noch offen: ${open.map((i) => i.label).join(", ")}.` };
  revalidatePath("/einstellungen/livegang");
  revalidatePath("/");
  return {};
}

/** Aufnahme in Suchmaschinen ein- oder ausschalten; wirkt sofort auf alle Seiten des Shops */
export async function setIndexingAction(_prev: LiveState, form: FormData): Promise<LiveState> {
  const { tenant } = await requirePermission("shop:publish");
  const value = form.get("indexing");
  if (value !== "true" && value !== "false") return { error: "Bitte noch einmal versuchen." };
  await withTenant(db, tenant.tenantId, (tx) => setShopIndexing(tx, value === "true"));
  revalidatePath("/einstellungen/livegang");
  return {};
}
