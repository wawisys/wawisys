/*
 * Startseite umleiten: Ist HOME_REDIRECT_URL gesetzt (zur Laufzeit, nur https), führt „/“ dorthin.
 * Rechtsseiten und /apps bleiben erreichbar. In der Cloud zeigt wawisys.com so auf
 * app.wawisys.com; leer = die Startseite der Website wird gezeigt.
 */

type Env = Partial<Record<string, string | undefined>>;

export function homeRedirectTarget(pathname: string, env: Env = process.env): string | null {
  if (pathname !== "/") return null;
  try {
    const url = new URL(env.HOME_REDIRECT_URL?.trim() ?? "");
    return url.protocol === "https:" ? url.href : null;
  } catch {
    return null;
  }
}
