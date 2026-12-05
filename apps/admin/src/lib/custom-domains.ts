import { Resolver } from "node:dns/promises";
import { env } from "./env";
import { mittwaldConfig, request, type MittwaldConfig } from "./shop-domains";

/*
 * Eigene Domains der Händler (ENTSCHEIDUNGEN.md, Punkt 22). Zwei Nachweise: unser TXT
 * `_wawisys-verify.<domain>` (Token je Shop – die Domain gehört diesem Händler) und der TXT von
 * mittwald (`domainVerification=<Projekt>`, gleich für alle Shops – ohne ihn bleibt der Ingress
 * abgeschaltet und es gibt kein Zertifikat). Ingress-Aufrufe wie bei den Subdomains.
 */

export const mittwaldTxt = (): string =>
  env.MITTWALD_PROJECT_ID
    ? `domainVerification=${env.MITTWALD_PROJECT_ID}`
    : "domainVerification=…";

export interface DnsFindings {
  tokenFound: boolean;
  pointsToUs: boolean;
  addresses: string[];
}

export interface DnsLookup {
  txt(name: string): Promise<string[]>;
  a(name: string): Promise<string[]>;
}

/** Öffentliche Resolver, damit kein alter Eintrag aus einem Zwischenspeicher zählt */
export function publicDns(): DnsLookup {
  const resolver = new Resolver({ timeout: 5000, tries: 2 });
  resolver.setServers(["1.1.1.1", "8.8.8.8"]);
  const safe = async <T>(fn: () => Promise<T>, empty: T): Promise<T> => {
    try {
      return await fn();
    } catch {
      return empty;
    }
  };
  return {
    txt: (name) =>
      safe(async () => (await resolver.resolveTxt(name)).map((parts) => parts.join("")), []),
    a: (name) => safe(() => resolver.resolve4(name), []),
  };
}

export async function checkDns(
  hostname: string,
  token: string,
  lookup: DnsLookup = publicDns(),
  ingressIp: string = env.SHOP_INGRESS_IP,
): Promise<DnsFindings> {
  const [txt, addresses] = await Promise.all([
    lookup.txt(`_wawisys-verify.${hostname}`),
    lookup.a(hostname),
  ]);
  return {
    tokenFound: txt.some((value) => value.trim() === token),
    pointsToUs: addresses.length > 0 && addresses.every((ip) => ip === ingressIp),
    addresses,
  };
}

export interface IngressState {
  enabled: boolean;
  ownershipVerified: boolean;
  certificate: boolean;
  deadlineExceeded: boolean;
}

export async function getIngress(config: MittwaldConfig, id: string): Promise<IngressState | null> {
  const res = await request(config, `/ingresses/${id}`, { method: "GET" }, fetch);
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`mittwald: Ingress lesen fehlgeschlagen (${res.status})`);
  const body = (await res.json()) as {
    isEnabled: boolean;
    ownership: { verified: boolean };
    tls: { isCreated?: boolean; certificateId?: string };
    dnsValidationErrors: string[];
  };
  return {
    enabled: body.isEnabled,
    ownershipVerified: body.ownership.verified,
    certificate: Boolean(body.tls.isCreated || body.tls.certificateId),
    deadlineExceeded: body.dnsValidationErrors.includes(
      "ERROR_ACME_CERTIFICATE_REQUEST_DEADLINE_EXCEEDED",
    ),
  };
}

/** mittwald prüft seinen TXT-Eintrag; false, solange er fehlt (412) */
export async function verifyIngressOwnership(config: MittwaldConfig, id: string): Promise<boolean> {
  const res = await request(
    config,
    `/ingresses/${id}/actions/verify-ownership`,
    { method: "POST", body: "{}" },
    fetch,
  );
  if (res.ok) return true;
  if (res.status === 412) return false;
  throw new Error(`mittwald: Inhaberschaft prüfen fehlgeschlagen (${res.status})`);
}

/** Zertifikat neu anfordern, wenn die Frist von Let's Encrypt verstrichen ist */
export async function requestCertificate(config: MittwaldConfig, id: string): Promise<void> {
  const res = await request(
    config,
    `/ingresses/${id}/actions/request-acme-certificate-issuance`,
    { method: "POST", body: "{}" },
    fetch,
  );
  if (!res.ok && res.status !== 412) {
    throw new Error(`mittwald: Zertifikat anfordern fehlgeschlagen (${res.status})`);
  }
}

export async function deleteIngress(config: MittwaldConfig, id: string): Promise<void> {
  const res = await request(config, `/ingresses/${id}`, { method: "DELETE" }, fetch);
  if (!res.ok && res.status !== 404) {
    throw new Error(`mittwald: Ingress löschen fehlgeschlagen (${res.status})`);
  }
}

export { mittwaldConfig };
