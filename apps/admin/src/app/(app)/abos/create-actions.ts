"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import {
  atBerlinDay,
  createManualSubscription,
  isShippingCountry,
  PortalError,
  withTenant,
} from "@wawisys/db";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/session";

export interface CreateState {
  error?: string;
  values?: Record<string, string>;
}

const schema = z.object({
  email: z.email("Bitte eine gültige E-Mail-Adresse angeben.").max(200),
  name: z.string().trim().min(2, "Bitte einen Namen angeben.").max(120),
  company: z.string().trim().max(120),
  street: z.string().trim().min(3, "Bitte Straße und Hausnummer angeben.").max(120),
  postalCode: z.string().trim().min(3, "Bitte die Postleitzahl angeben.").max(12),
  city: z.string().trim().min(2, "Bitte den Ort angeben.").max(80),
  country: z.string().refine(isShippingCountry, "Bitte ein Land wählen."),
  variantId: z.uuid("Bitte einen Artikel wählen."),
  planId: z.uuid("Bitte einen Plan wählen."),
  quantity: z.coerce.number().int().min(1, "Menge ab 1.").max(99, "Höchstens 99."),
  start: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Bitte den Tag der ersten Lieferung wählen."),
  payment: z.enum(["invoice", "link"]),
});

/** Abo von Hand anlegen (Sprint S5) – danach zur Detailseite */
export async function createSubscriptionAction(
  _prev: CreateState,
  form: FormData,
): Promise<CreateState> {
  const { tenant, session } = await requirePermission("subscriptions:write");
  const values = Object.fromEntries(
    [...form.entries()].filter((e): e is [string, string] => typeof e[1] === "string"),
  );
  const parsed = schema.safeParse(values);
  if (!parsed.success) return { error: parsed.error.issues[0]!.message, values };
  const d = parsed.data;
  // 9 Uhr Berliner Zeit am gewählten Tag – ist das heute schon vorbei, ab jetzt
  const day = atBerlinDay(d.start, new Date("2026-01-01T08:00:00Z"));
  if (!day) return { error: "Bitte ein gültiges Datum wählen.", values };
  const start = new Date(Math.max(day.getTime(), Date.now()));
  let id: string;
  try {
    const contract = await withTenant(db, tenant.tenantId, (tx) =>
      createManualSubscription(
        tx,
        tenant.tenantId,
        {
          email: d.email,
          address: {
            name: d.name,
            company: d.company || undefined,
            street: d.street,
            postalCode: d.postalCode,
            city: d.city,
            country: d.country,
          },
          variantId: d.variantId,
          planId: d.planId,
          quantity: d.quantity,
          start,
          payment: d.payment,
        },
        session.user.id,
      ),
    );
    id = contract.id;
  } catch (error) {
    if (error instanceof PortalError) return { error: error.message, values };
    throw error;
  }
  redirect(`/abos/${id}?hinweis=created`);
}
