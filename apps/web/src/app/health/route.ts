/** Für den Docker-Healthcheck und die Überwachung; die Marketing-Seite hat keine Datenbank. */
export function GET() {
  return Response.json({ status: "ok", service: "web" });
}

export const dynamic = "force-dynamic";
