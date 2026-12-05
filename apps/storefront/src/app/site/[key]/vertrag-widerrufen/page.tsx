import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getOrderByToken, withTenant } from "@wawisys/db";
import { LEGAL_PAGES } from "@wawisys/db/legal";
import { db } from "@/lib/db";
import { getFront, shopBase } from "@/lib/front";
import { WithdrawForm } from "./withdraw-form";

/*
 * Widerrufsfunktion nach § 356a BGB (seit 19.06.2026): ständig erreichbar über den Fuß jeder
 * Seite, Formular mit Name, Vertrag und E-Mail, Bestätigung über „Widerruf bestätigen“,
 * Eingangsbestätigung per Mail. Von der Statusseite aus vorausgefüllt.
 */

export const metadata: Metadata = {
  title: "Vertrag widerrufen",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

type Params = {
  params: Promise<{ key: string }>;
  searchParams: Promise<{ bestellung?: string }>;
};

export default async function WithdrawPage({ params, searchParams }: Params) {
  const front = await getFront((await params).key);
  if (!front) notFound();
  const base = await shopBase();
  const token = (await searchParams).bestellung;
  const order =
    token && /^[A-Za-z0-9_-]{20,64}$/.test(token)
      ? await withTenant(db, front.shop.tenantId, (tx) =>
          getOrderByToken(tx, front.shop.shopId, token),
        )
      : null;
  const initial: Record<string, string> = order
    ? { name: order.billingAddress.name, contract: String(order.number), email: order.email }
    : {};

  return (
    <div className="mx-auto max-w-xl space-y-6 px-4 py-10">
      <h1 className="font-display text-3xl font-semibold tracking-tight">Vertrag widerrufen</h1>
      <p className="text-muted">
        Hier kannst du einen Kauf bei {front.shop.name} widerrufen. Mehr dazu in der{" "}
        <Link href={`${base}/${LEGAL_PAGES.withdrawal.path}`} className="text-brand underline">
          Widerrufsbelehrung
        </Link>
        .
      </p>
      <WithdrawForm initial={initial} />
    </div>
  );
}
