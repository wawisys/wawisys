import type { Metadata } from "next";
import { listUserTenants, ownTenantBlock, withTenant } from "@wawisys/db";
import { buttonClass, Card } from "@wawisys/ui";
import { signOut } from "../(auth)/actions";
import { db } from "@/lib/db";
import { getSession, isUserBlocked } from "@/lib/session";
import { redirect } from "next/navigation";

export const metadata: Metadata = { title: "Gesperrt" };

/**
 * Hinweis bei einer Sperre durch den Betreiber (Sprint B): Person gesperrt oder alle eigenen
 * Firmen gesperrt. Den Grund einer Firmensperre sieht nur, wer Mitglied ist (RLS).
 */
export default async function BlockedPage() {
  const session = await getSession();
  if (!session) redirect("/login");
  const personBlocked = await isUserBlocked(session.user.id);
  const blocked = personBlocked
    ? []
    : await Promise.all(
        (await listUserTenants(db, session.user.id))
          .filter((t) => t.blocked)
          .map(async (t) => ({
            name: t.name,
            block: await withTenant(db, t.tenantId, (tx) => ownTenantBlock(tx)),
          })),
      );
  if (!personBlocked && blocked.length === 0) redirect("/");

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col justify-center px-4 py-10">
      <p className="mb-8 text-center text-2xl font-semibold tracking-tight">wawisys</p>
      <Card className="space-y-3">
        <h1 className="text-lg font-semibold">
          {personBlocked ? "Dein Konto ist gesperrt" : "Deine Firma ist gesperrt"}
        </h1>
        {personBlocked ? (
          <p className="text-sm text-muted">Mit diesem Konto ist keine Anmeldung möglich.</p>
        ) : (
          <ul className="space-y-2 text-sm">
            {blocked.map((b) => (
              <li key={b.name}>
                <span className="font-medium">{b.name}</span>
                {b.block ? <span className="text-muted"> – Grund: {b.block.reason}</span> : null}
              </li>
            ))}
          </ul>
        )}
        {!personBlocked ? (
          <p className="text-sm text-muted">
            Der Shop ist solange nicht erreichbar; Abos deiner Kunden ruhen, es wird nichts
            abgebucht. Deine Daten bleiben erhalten.
          </p>
        ) : null}
        <p className="text-sm">
          Fragen und Klärung:{" "}
          <a className="font-medium underline underline-offset-2" href="mailto:hello@wawisys.com">
            hello@wawisys.com
          </a>
        </p>
        <form action={signOut}>
          <button type="submit" className={buttonClass("secondary", "w-full")}>
            Abmelden
          </button>
        </form>
      </Card>
    </main>
  );
}
