import Link from "next/link";

/*
 * Gesperrte Seite „nur für Mitglieder“ (S8). Angemeldet wird wie im Kundenportal per Link; danach
 * geht es zurück auf diese Seite.
 */
export function MembersOnly({
  base,
  path,
  title,
  signedIn,
}: {
  base: string;
  /** Rückweg nach der Anmeldung, z. B. /produkt/kaffee */
  path: string;
  title: string;
  /** Angemeldet, aber gerade keine Mitgliedschaft */
  signedIn: boolean;
}) {
  return (
    <div className="mx-auto max-w-xl space-y-4 px-4 py-16 text-center">
      <p className="text-sm font-medium uppercase tracking-wide text-brand">Nur für Mitglieder</p>
      <h1 className="font-display text-3xl font-semibold tracking-tight">{title}</h1>
      <p className="text-muted">
        {signedIn
          ? "Zu deiner Adresse gibt es gerade keine laufende Mitgliedschaft. Melde dich mit der Adresse deiner Mitgliedschaft an."
          : "Diesen Bereich sehen nur Mitglieder. Melde dich mit der E-Mail-Adresse deiner Mitgliedschaft an – ein Passwort brauchst du nicht."}
      </p>
      <Link
        href={`${base}/abo?weiter=${encodeURIComponent(path)}`}
        className="shop-button inline-flex min-h-12 items-center rounded-button px-6 font-medium"
      >
        Als Mitglied anmelden
      </Link>
    </div>
  );
}
