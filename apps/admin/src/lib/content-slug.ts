import { CONTENT_SLUG_MAX } from "@wawisys/db/content";
import { slugify } from "@wawisys/db/slug";

/**
 * Adresse beim erneuten Abgleich: die bestehende bleibt (der Händler hat sie vielleicht geändert),
 * außer sie ist nur die auf 40 Zeichen gekürzte Fassung der alten Adresse aus einem früheren
 * Import – dann gilt die volle.
 */
export function keptSlug(existing: string | undefined, original: string): string {
  if (!existing) return original;
  const full = slugify(original, CONTENT_SLUG_MAX);
  const truncated = existing.length >= 39 && existing.length <= 40 && full.length > 40;
  return truncated && full.startsWith(existing) ? full : existing;
}
