/** Offizielles Repo; nur dafür passt der Commit der eigenen Images (GIT_SHA) zum Link. */
export const OFFICIAL_SOURCE_URL = "https://github.com/wawisys/wawisys";

/**
 * Ziel des Links „Quellcode“ (AGPL-3.0 § 13) oder null, wenn er nicht erscheinen soll.
 * Leeres SOURCE_URL blendet ihn aus (wawisys Cloud, solange das Repo privat ist). Beim
 * offiziellen Repo zeigt er auf den genau laufenden Stand, sonst auf das angegebene Repo.
 */
export function sourceCodeUrl(sourceUrl: string, gitSha?: string): string | null {
  if (!sourceUrl) return null;
  const base = sourceUrl.replace(/\/+$/, "");
  if (base === OFFICIAL_SOURCE_URL && gitSha && /^[0-9a-f]{7,40}$/.test(gitSha)) {
    return `${base}/tree/${gitSha}`;
  }
  return base;
}
