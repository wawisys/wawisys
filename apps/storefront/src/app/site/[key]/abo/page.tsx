import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  describeSchedule,
  downloadsForEmail,
  formatDeliveryDate,
  listPortalContracts,
  withTenant,
} from "@wawisys/db";
import { formatPrice } from "@wawisys/db/catalog";
import { DownloadList } from "@/components/download-list";
import { db } from "@/lib/db";
import { getFront, shopBase } from "@/lib/front";
import { isReturnPath, portalSession } from "@/lib/portal";
import { logoutAction } from "./actions";
import { STATUS } from "./labels";
import { LoginForm } from "./login-form";

/*
 * Kundenportal (Sprint S4): ohne Anmeldung das Formular für den Link, angemeldet alle Abos der
 * Adresse bei diesem Shop.
 */

export const metadata: Metadata = {
  title: "Mein Abo",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default async function PortalPage({
  params,
  searchParams,
}: {
  params: Promise<{ key: string }>;
  searchParams: Promise<{ link?: string; weiter?: string }>;
}) {
  const front = await getFront((await params).key);
  if (!front) notFound();
  const session = await portalSession(front);
  const base = await shopBase();

  if (!session) {
    const query = await searchParams;
    const invalid = query.link === "ungueltig";
    // Von einer Seite nur für Mitglieder (S8): nach der Anmeldung zurück dorthin
    const next = isReturnPath(query.weiter) ? query.weiter : null;
    return (
      <div className="mx-auto max-w-xl space-y-6 px-4 py-10">
        <h1 className="font-display text-3xl font-semibold tracking-tight">
          {next === "/kasse" ? "Anmelden" : "Mein Abo"}
        </h1>
        {invalid ? (
          <p role="alert" className="rounded-card border border-danger p-4 text-sm">
            Dieser Anmeldelink ist abgelaufen oder wurde schon benutzt. Fordere einfach einen neuen
            an.
          </p>
        ) : null}
        <p className="text-muted">
          {next === "/kasse"
            ? `Für Kauf auf Rechnung bei ${front.shop.name} melde dich mit der E-Mail-Adresse an, die dafür freigeschaltet ist. Ein Passwort brauchst du nicht – wir schicken dir einen Anmeldelink, danach geht es zurück zur Kasse.`
            : next
              ? `Melde dich mit der E-Mail-Adresse deiner Mitgliedschaft bei ${front.shop.name} an. Ein Passwort brauchst du nicht – wir schicken dir einen Anmeldelink, danach geht es zurück zum Artikel.`
              : `Hier kannst du dein Abo bei ${front.shop.name} pausieren, eine Lieferung überspringen, den Termin verschieben oder kündigen. Ein Passwort brauchst du nicht – wir schicken dir einen Anmeldelink.`}
        </p>
        <LoginForm next={next} />
        <p className="text-sm text-muted">
          Du hast ein Kundenkonto?{" "}
          <Link
            href={`${base}/konto?weiter=${encodeURIComponent(next ?? "/abo")}`}
            className="text-brand underline"
          >
            Mit Passwort anmelden
          </Link>
        </p>
        <p className="text-sm text-muted">
          Nur kündigen?{" "}
          <Link href={`${base}/kuendigen`} className="text-brand underline">
            Verträge hier kündigen
          </Link>{" "}
          geht auch ohne Anmeldung.
        </p>
      </div>
    );
  }

  const { contracts, downloads } = await withTenant(db, front.shop.tenantId, async (tx) => ({
    contracts: await listPortalContracts(tx, session.email),
    // Digitale Artikel und Ausgaben (S8) aus allen bezahlten Bestellungen der Adresse
    downloads: await downloadsForEmail(tx, session.email),
  }));
  return (
    <div className="mx-auto max-w-2xl space-y-6 px-4 py-10">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h1 className="font-display text-3xl font-semibold tracking-tight">Meine Abos</h1>
        <form action={logoutAction}>
          <button type="submit" className="min-h-11 text-sm text-muted underline">
            Abmelden
          </button>
        </form>
      </div>
      <p className="text-sm text-muted">Angemeldet als {session.email}</p>
      {contracts.length === 0 ? (
        <p>Zu dieser Adresse gibt es keine Abos.</p>
      ) : (
        <ul className="space-y-4">
          {contracts.map(({ contract, lines, next }) => (
            <li key={contract.id}>
              <Link
                href={`${base}/abo/${contract.number}`}
                className="block space-y-2 rounded-card border border-border p-4 hover:border-text"
              >
                <div className="flex items-baseline justify-between gap-3">
                  <h2 className="font-display text-lg font-semibold">
                    {contract.terms.name}{" "}
                    <span className="text-sm font-normal text-muted">Abo {contract.number}</span>
                  </h2>
                  <span className="text-sm font-medium">{STATUS[contract.status]}</span>
                </div>
                <p className="text-sm text-muted">
                  {lines.map((l) => `${l.quantity} × ${l.title}`).join(", ")} ·{" "}
                  {describeSchedule(contract.terms)}
                </p>
                {next && contract.nextAt ? (
                  <p className="text-sm">
                    Nächste Lieferung am <strong>{formatDeliveryDate(contract.nextAt)}</strong>
                    {next.total !== null ? <> · {formatPrice(next.total)}</> : null}
                  </p>
                ) : null}
                <p className="text-sm font-medium text-brand">Verwalten →</p>
              </Link>
            </li>
          ))}
        </ul>
      )}
      {downloads.length > 0 ? (
        <section aria-labelledby="downloads" className="space-y-3">
          <h2 id="downloads" className="font-display text-xl font-semibold">
            Meine Downloads
          </h2>
          <DownloadList base={base} downloads={downloads} showProduct />
        </section>
      ) : null}
    </div>
  );
}
