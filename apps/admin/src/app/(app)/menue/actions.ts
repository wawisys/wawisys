"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import {
  checkMenu,
  isLocked,
  MENU_KINDS,
  MENU_LOCATIONS,
  MENU_LIMITS,
  resetShopMenu,
  saveShopMenu,
  withTenant,
  type MenuItem,
} from "@wawisys/db";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/session";

/* Menüs des Shops (Phase N, N2) – Recht shop:design wie „Shop gestalten“ und Content */

export interface MenuState {
  error?: string;
  message?: string;
}

const leaf = z.object({
  id: z.string().min(1).max(64),
  kind: z.enum(MENU_KINDS),
  ref: z.string().uuid().optional(),
  label: z
    .string()
    .max(MENU_LIMITS.label, `Beschriftung höchstens ${MENU_LIMITS.label} Zeichen.`)
    .optional(),
  href: z.string().max(500).optional(),
});

const item = leaf.extend({
  children: z.array(leaf).max(MENU_LIMITS.header.children).optional(),
});

const schema = z.object({
  location: z.enum(MENU_LOCATIONS),
  items: z.array(item).max(40),
});

export async function saveMenuAction(_prev: MenuState, form: FormData): Promise<MenuState> {
  const { tenant } = await requirePermission("shop:design");
  let raw: unknown;
  try {
    raw = { location: form.get("location"), items: JSON.parse(String(form.get("items") ?? "[]")) };
  } catch {
    return { error: "Das Menü ließ sich nicht lesen. Bitte die Seite neu laden." };
  }
  const parsed = schema.safeParse(raw);
  if (!parsed.success) return { error: parsed.error.issues[0]!.message };
  // Feste Wortlaute (Rechtsseiten, Widerruf, Kündigung) behalten ihre Beschriftung
  const items: MenuItem[] = parsed.data.items.map((i) => ({
    ...i,
    label: isLocked(i) ? undefined : i.label?.trim() || undefined,
    href: i.href?.trim() || undefined,
    children: i.children?.length
      ? i.children.map((c) => ({
          ...c,
          label: c.label?.trim() || undefined,
          href: c.href?.trim() || undefined,
        }))
      : undefined,
  }));
  const error = checkMenu(parsed.data.location, items);
  if (error) return { error };
  await withTenant(db, tenant.tenantId, (tx) =>
    saveShopMenu(tx, tenant.tenantId, parsed.data.location, items),
  );
  revalidatePath("/menue");
  return { message: "Gespeichert – der Shop zeigt das Menü ab sofort." };
}

export async function resetMenuAction(form: FormData): Promise<void> {
  const { tenant } = await requirePermission("shop:design");
  const location = z.enum(MENU_LOCATIONS).catch("header").parse(form.get("location"));
  await withTenant(db, tenant.tenantId, (tx) => resetShopMenu(tx, location));
  revalidatePath("/menue");
}
