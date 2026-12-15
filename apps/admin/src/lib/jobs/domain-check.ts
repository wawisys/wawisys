import {
  choosePrimary,
  domainHostnameTaken,
  finishJob,
  getDomain,
  listDomains,
  queueDomainCheck,
  setPrimaryDomain,
  updateDomainCheck,
  withTenant,
  type ClaimedJob,
  type Domain,
} from "@wawisys/db";
import {
  checkDns,
  getIngress,
  mittwaldConfig,
  requestCertificate,
  verifyIngressOwnership,
} from "../custom-domains";
import { db } from "../db";
import { env } from "../env";
import { createIngress, findIngress } from "../shop-domains";

/*
 * Prüft eine Händler-Domain Schritt für Schritt und reiht sich neu ein, bis sie live ist:
 * 1. unser TXT-Token und A-Record → dnsStatus „verified“ (ab hier liefert die Storefront aus)
 * 2. Ingress bei mittwald anlegen, mittwald prüft seinen TXT
 * 3. Zertifikat da → sslStatus „active“; die zuerst eingetragene Domain wird Hauptadresse
 * Selbst gehostet entfällt 2: Das Zertifikat holt der eigene Reverse-Proxy beim ersten Aufruf
 * (Caddy on demand, fragt /tls-check der Storefront) – nach Schritt 1 ist die Domain aktiv.
 * Alle 5 Minuten, 72 Stunden lang; danach „failed“ – „Jetzt prüfen“ startet neu.
 */

const RETRY_SECONDS = 300;
const GIVE_UP_MS = 72 * 60 * 60 * 1000;

type Step = { done: boolean; error: string | null };

async function step(
  domain: Domain,
): Promise<Step & { update: Parameters<typeof updateDomainCheck>[2] }> {
  const dns = await checkDns(domain.hostname, domain.verifyToken);
  if (!dns.tokenFound || !dns.pointsToUs) {
    const missing = [
      !dns.pointsToUs
        ? dns.addresses.length
          ? `A-Record zeigt auf ${dns.addresses.join(", ")} statt ${env.SHOP_INGRESS_IP}`
          : `A-Record auf ${env.SHOP_INGRESS_IP} fehlt`
        : null,
      !dns.tokenFound ? `TXT _wawisys-verify.${domain.hostname} fehlt` : null,
    ].filter(Boolean);
    // Nachweis weg (z. B. DNS geändert): nicht mehr ausliefern
    return {
      done: false,
      error: `${missing.join(", ")}.`,
      update: domain.dnsStatus === "verified" ? { dnsStatus: "pending" } : {},
    };
  }
  const update: Parameters<typeof updateDomainCheck>[2] = {
    dnsStatus: "verified",
    verifiedAt: domain.verifiedAt ?? new Date(),
  };

  if (env.SELF_HOSTED) {
    return { done: true, error: null, update: { ...update, sslStatus: "active" } };
  }
  const config = mittwaldConfig();
  if (!config) {
    return { done: false, error: "Lokal ohne mittwald-Zugang: kein Zertifikat.", update };
  }
  let ingressId = domain.ingressId;
  if (!ingressId) {
    ingressId =
      (await findIngress(config, domain.hostname)) ??
      (await createIngress(config, domain.hostname));
    if (!ingressId) {
      return { done: false, error: "Ingress bei mittwald existiert schon – bitte melden.", update };
    }
    update.ingressId = ingressId;
  }
  const ingress = await getIngress(config, ingressId);
  if (!ingress) {
    // Von Hand gelöscht: beim nächsten Lauf neu anlegen
    return {
      done: false,
      error: "Ingress fehlt bei mittwald, wird neu angelegt.",
      update: { ...update, ingressId: null },
    };
  }
  if (!ingress.ownershipVerified && !(await verifyIngressOwnership(config, ingressId))) {
    return {
      done: false,
      error: `mittwald findet den TXT-Eintrag „domainVerification=…“ an ${domain.hostname} noch nicht.`,
      update,
    };
  }
  if (ingress.deadlineExceeded) await requestCertificate(config, ingressId);
  if (!ingress.enabled || !ingress.certificate) {
    return { done: false, error: "Zertifikat wird ausgestellt (meist wenige Minuten).", update };
  }
  return { done: true, error: null, update: { ...update, sslStatus: "active" } };
}

export async function runDomainCheck(job: ClaimedJob): Promise<void> {
  const { domainId } = job.payload as { domainId: string };
  const domain = await withTenant(db, job.tenantId, (tx) => getDomain(tx, domainId));
  if (!domain) {
    await withTenant(db, job.tenantId, (tx) =>
      finishJob(tx, job.id, { status: "done", result: { skipped: "Domain gelöscht" } }),
    );
    return;
  }
  // Eine andere Firma hat die Domain inzwischen nachgewiesen: nicht weiter prüfen und vor allem
  // keinen Ingress bei mittwald anfassen
  if (
    !domain.verifiedAt &&
    (await withTenant(db, job.tenantId, (tx) => domainHostnameTaken(tx, domain.hostname)))
  ) {
    await withTenant(db, job.tenantId, async (tx) => {
      await updateDomainCheck(tx, domain.id, {
        dnsStatus: "failed",
        lastError: "Diese Domain ist bereits mit einem anderen Shop verbunden.",
      });
      await finishJob(tx, job.id, { status: "done", result: { skipped: "Domain vergeben" } });
    });
    return;
  }
  const result = await step(domain);
  const expired = !result.done && Date.now() - domain.createdAt.getTime() > GIVE_UP_MS;
  await withTenant(db, job.tenantId, async (tx) => {
    await updateDomainCheck(tx, domain.id, {
      ...result.update,
      lastError: result.error,
      ...(expired && result.update.dnsStatus !== "verified" ? { dnsStatus: "failed" } : {}),
      ...(expired && result.update.dnsStatus === "verified" ? { sslStatus: "failed" } : {}),
    });
    if (result.done) {
      // Die zuerst eingetragene Domain wird Hauptadresse, sobald sie aktiv ist; alle anderen
      // Adressen (Subdomain, www) leiten dann dauerhaft dorthin
      const primary = choosePrimary(await listDomains(tx));
      if (primary) await setPrimaryDomain(tx, primary);
    } else if (!expired) {
      await queueDomainCheck(tx, job.tenantId, domain.id, RETRY_SECONDS);
    }
    await finishJob(tx, job.id, {
      status: "done",
      result: { hostname: domain.hostname, done: result.done, error: result.error },
    });
  });
}
