import { NextResponse } from "next/server";
import { unsubscribeNewsletter, withTenant } from "@wawisys/db";
import { db } from "@/lib/db";
import { getFront } from "@/lib/front";

/*
 * Abmelden mit einem Klick aus dem Postfach (W4, RFC 8058): Mailprogramme schicken ein POST mit
 * „List-Unsubscribe=One-Click“ an die Adresse aus der Kopfzeile List-Unsubscribe – ohne Origin,
 * darum keine Herkunftsprüfung. Das Token erlaubt nur das Abmelden. Ein GET (Link geöffnet) führt
 * auf die Seite mit Knopf, damit Link-Vorschauen niemanden abmelden.
 */

type Params = { params: Promise<{ key: string; token: string }> };
const TOKEN = /^[\w-]{20,64}$/;

export async function POST(_request: Request, { params }: Params) {
  const { key, token } = await params;
  const front = await getFront(key);
  if (!front) return new NextResponse("Shop nicht gefunden.", { status: 404 });
  if (TOKEN.test(token))
    await withTenant(db, front.shop.tenantId, (tx) => unsubscribeNewsletter(tx, token));
  // Immer gleich – unbekannte Links verraten nichts
  return new NextResponse("Abgemeldet.", {
    status: 200,
    headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" },
  });
}

export async function GET(request: Request, { params }: Params) {
  const { token } = await params;
  const base = request.headers.get("x-shop-base") ?? "";
  return NextResponse.redirect(
    new URL(`${base}/newsletter/abmelden/${encodeURIComponent(token)}`, request.url),
    303,
  );
}
