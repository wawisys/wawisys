import { sql } from "@wawisys/db";
import { db } from "@/lib/db";

/** Für den Docker-Healthcheck und die Überwachung: App läuft und erreicht die Datenbank. */
export async function GET() {
  try {
    await db.execute(sql`select 1`);
    return Response.json({ status: "ok", service: "storefront" });
  } catch {
    return Response.json({ status: "error", service: "storefront" }, { status: 503 });
  }
}

export const dynamic = "force-dynamic";
