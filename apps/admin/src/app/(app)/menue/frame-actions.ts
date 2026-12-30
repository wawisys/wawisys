"use server";

import { revalidatePath } from "next/cache";
import {
  checkFooter,
  checkTopbar,
  resolveFooter,
  resolveTopbar,
  saveShopFrame,
  withTenant,
} from "@wawisys/db";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/session";
import type { MenuState } from "./actions";

/* Top-Leiste und Aufbau der Fußzeile (Q8) – Recht shop:design wie die Menüs */

const UNREADABLE = { error: "Die Eingaben ließen sich nicht lesen. Bitte die Seite neu laden." };

function parse(form: FormData): unknown {
  try {
    const raw = String(form.get("daten") ?? "");
    return raw.length > 20_000 ? null : JSON.parse(raw);
  } catch {
    return null;
  }
}

export async function saveTopbarAction(_prev: MenuState, form: FormData): Promise<MenuState> {
  const { tenant } = await requirePermission("shop:design");
  const raw = parse(form);
  if (!raw) return UNREADABLE;
  const error = checkTopbar(raw);
  if (error) return { error };
  await withTenant(db, tenant.tenantId, (tx) =>
    saveShopFrame(tx, tenant.tenantId, { topbar: resolveTopbar(raw) }),
  );
  revalidatePath("/menue");
  return { message: "Gespeichert – der Shop zeigt die Top-Leiste ab sofort so." };
}

export async function saveFooterAction(_prev: MenuState, form: FormData): Promise<MenuState> {
  const { tenant } = await requirePermission("shop:design");
  const raw = parse(form);
  if (!raw) return UNREADABLE;
  const error = checkFooter(raw);
  if (error) return { error };
  await withTenant(db, tenant.tenantId, (tx) =>
    saveShopFrame(tx, tenant.tenantId, { footer: resolveFooter(raw) }),
  );
  revalidatePath("/menue");
  return { message: "Gespeichert – der Shop zeigt die Fußzeile ab sofort so." };
}
