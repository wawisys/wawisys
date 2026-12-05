/**
 * Beim Start der Admin-App:
 * - fehlende Shop-Subdomains bei mittwald anlegen, danach alle 10 Minuten (src/lib/shop-domains.ts;
 *   ohne mittwald-Konfiguration passiert nichts)
 * - Worker für Hintergrund-Jobs starten (src/lib/jobs/worker.ts)
 * - SMTP-Zugang prüfen und das Ergebnis ins Log schreiben (src/lib/mail.ts)
 */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { scheduleShopDomainSync } = await import("./lib/shop-domains");
  scheduleShopDomainSync();
  setInterval(scheduleShopDomainSync, 10 * 60 * 1000).unref();
  const { startWorker } = await import("./lib/jobs/worker");
  startWorker();
  const { checkSmtp } = await import("./lib/mail");
  void checkSmtp();
}
