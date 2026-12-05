import type { ResolvedShop } from "@wawisys/db";
import { resolveHost, type HostTarget } from "./host";

/*
 * Selbst hosten (docs/SELBST-HOSTEN.md): Caddy holt Zertifikate „on demand“ und fragt vorher hier,
 * ob es den Host gibt. Erlaubt sind nur Subdomains bestehender Shops und verifizierte
 * Händler-Domains – sonst könnte jeder beliebige Namen auf den Server zeigen lassen und
 * Zertifikate (und damit die Rate-Limits von Let's Encrypt) verbrauchen.
 */
export async function tlsAllowed(
  domain: string | null,
  baseDomain: string,
  lookup: (target: HostTarget) => Promise<ResolvedShop | null>,
): Promise<boolean> {
  const target = resolveHost(domain, baseDomain);
  if (!target) return false;
  return (await lookup(target)) !== null;
}
