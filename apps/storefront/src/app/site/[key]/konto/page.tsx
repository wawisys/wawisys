import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getAccount, listAccountOrders, withTenant } from "@wawisys/db";
import { formatPrice } from "@wawisys/db/catalog";
import { loadCartView } from "@/lib/cart";
import { db } from "@/lib/db";
import { getFront, shopBase } from "@/lib/front";
import { ReorderButton } from "@/components/reorder-button";
import { accountSession, freshLinkSession, isReturnPath } from "@/lib/portal";
import { savedProductIds } from "@/lib/wishlist";
import { logoutAction } from "./actions";
import { CloseAccountForm, LinkForm, LoginForm, PasswordForm, ProfileForm } from "./forms";

/*
 * Kundenkonto im Shop (Sprint C11). Abgemeldet: Anmelden mit Passwort oder Link per Mail.
 * Angemeldet ohne Passwort (erster Link): erst das Passwort festlegen. Sonst Bestellungen, Abos,
 * Adressen, Passwort, Abmelden und Konto schließen. Merkliste und „Erneut bestellen“: C13.
 */

export const metadata: Metadata = {
  title: "Mein Konto",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

const STATUS = {
  new: "Eingegangen",
  paid: "Bezahlt",
  shipped: "Versendet",
  cancelled: "Storniert",
} as const;

const date = (d: Date) =>
  d.toLocaleDateString("de-DE", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    timeZone: "Europe/Berlin",
  });

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-4 rounded-card border border-border p-4 sm:p-6">
      <h2 className="font-display text-xl font-semibold">{title}</h2>
      {children}
    </section>
  );
}

export default async function AccountPage({
  params,
  searchParams,
}: {
  params: Promise<{ key: string }>;
  searchParams: Promise<{
    link?: string;
    geschlossen?: string;
    weiter?: string;
    passwort?: string;
  }>;
}) {
  const front = await getFront((await params).key);
  if (!front) notFound();
  const base = await shopBase();
  const query = await searchParams;
  const next = isReturnPath(query.weiter) && query.weiter !== "/konto" ? query.weiter : null;
  const session = await accountSession(front);

  if (!session) {
    return (
      <div className="mx-auto max-w-xl space-y-6 px-4 py-10">
        <h1 className="font-display text-3xl font-semibold tracking-tight">Mein Konto</h1>
        {query.link === "ungueltig" ? (
          <p role="alert" className="rounded-card border border-danger p-4 text-sm">
            Dieser Link ist abgelaufen oder wurde schon benutzt. Fordere einfach einen neuen an.
          </p>
        ) : null}
        {query.geschlossen ? (
          <p role="status" className="rounded-card border border-border p-4 text-sm">
            Dein Konto ist geschlossen und du bist überall abgemeldet. Deine Bestellungen bleiben
            bei {front.shop.name}, denn Rechnungen müssen aufbewahrt werden.
          </p>
        ) : null}
        <p className="text-muted">
          {next === "/kasse"
            ? "Melde dich an – für Kauf auf Rechnung mit der Adresse, die dafür freigeschaltet ist. Danach geht es zurück zur Kasse."
            : `Im Konto bei ${front.shop.name} siehst du deine Bestellungen mit Rechnungen und Sendungsverfolgung, verwaltest deine Abos und speicherst deine Adressen für die Kasse.`}
        </p>
        <Section title="Anmelden">
          <LoginForm next={next} />
        </Section>
        <Section title="Neu hier oder Passwort vergessen?">
          <p className="text-sm text-muted">
            Wir schicken dir einen Link per Mail. Damit legst du dein Konto an, setzt ein neues
            Passwort oder meldest dich ohne Passwort an. Bestellungen, die du schon mit dieser
            Adresse aufgegeben hast, erscheinen dann gleich im Konto.
          </p>
          <LinkForm />
        </Section>
      </div>
    );
  }

  const { account, orders } = await withTenant(db, front.shop.tenantId, async (tx) => ({
    account: await getAccount(tx, session.email),
    orders: await listAccountOrders(tx, front.shop.shopId, session.email),
  }));
  const freshLink = freshLinkSession(session);

  const logout = (
    <form action={logoutAction}>
      <button type="submit" className="min-h-11 text-sm text-brand underline">
        Abmelden
      </button>
    </form>
  );

  // Erster Link: erst das Passwort, dann das Konto
  if (!account.hasPassword) {
    return (
      <div className="mx-auto max-w-xl space-y-6 px-4 py-10">
        <h1 className="font-display text-3xl font-semibold tracking-tight">Passwort festlegen</h1>
        <p className="text-muted">
          Du bist als <strong>{account.email}</strong> angemeldet. Lege ein Passwort fest – damit
          meldest du dich künftig bei {front.shop.name} an. Der Link per Mail bleibt als Weg, falls
          du es vergisst.
        </p>
        <PasswordForm initial needsCurrent={false} next={next} />
        {logout}
      </div>
    );
  }

  const countries = (await loadCartView(front, null)).countries;
  const saved = (await savedProductIds(front)).length;

  return (
    <div className="mx-auto max-w-3xl space-y-6 px-4 py-10">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h1 className="font-display text-3xl font-semibold tracking-tight">Mein Konto</h1>
        {logout}
      </div>
      {query.passwort === "gespeichert" ? (
        <p role="status" className="rounded-card border border-border p-4 text-sm">
          Dein Passwort ist gespeichert. Auf anderen Geräten bist du jetzt abgemeldet.
        </p>
      ) : null}
      <p className="text-muted">
        Angemeldet als <strong>{account.email}</strong>
        {account.number ? ` · Kundennummer ${account.number}` : ""}
      </p>

      <Section title="Bestellungen">
        {orders.length === 0 ? (
          <p className="text-sm text-muted">
            Noch keine Bestellungen mit dieser Adresse.{" "}
            <Link href={`${base}/`} className="text-brand underline">
              Zum Shop
            </Link>
          </p>
        ) : (
          <ul className="divide-y divide-border">
            {orders.map((o) => (
              <li key={o.number} className="space-y-1 pb-3">
                <Link
                  href={`${base}/bestellung/${o.statusToken}`}
                  className="flex min-h-14 flex-wrap items-center justify-between gap-x-4 gap-y-1 pt-3"
                >
                  <span>
                    <span className="font-medium">Bestellung {o.number}</span>
                    {o.test ? <span className="text-muted"> · Test</span> : null}
                    <span className="block text-sm text-muted">
                      {date(o.createdAt)} · {o.items} Artikel
                    </span>
                  </span>
                  <span className="text-right text-sm">
                    <span className="block font-medium">{formatPrice(o.total)}</span>
                    <span className="text-muted">{STATUS[o.status]}</span>
                  </span>
                </Link>
                {/* Erneut bestellen (C13): zu heutigen Preisen in den Warenkorb */}
                <ReorderButton token={o.statusToken} compact />
              </li>
            ))}
          </ul>
        )}
        <p className="text-xs text-muted">
          Rechnung, Gutschriften, Sendungsverfolgung und Widerruf findest du in der jeweiligen
          Bestellung.
        </p>
      </Section>

      <Section title="Merkliste">
        <p className="text-sm">
          {saved === 0
            ? "Noch nichts gemerkt – tippe bei einem Artikel auf das Herz. "
            : saved === 1
              ? "1 Artikel gemerkt, auf allen Geräten. "
              : `${saved} Artikel gemerkt, auf allen Geräten. `}
          <Link href={`${base}/merkliste`} className="text-brand underline">
            Zur Merkliste
          </Link>
        </p>
      </Section>

      {account.subscriptions > 0 ? (
        <Section title="Abos">
          <p className="text-sm">
            Pausieren, eine Lieferung überspringen, den Termin verschieben oder kündigen:{" "}
            <Link href={`${base}/abo`} className="text-brand underline">
              Meine Abos ({account.subscriptions})
            </Link>
          </p>
        </Section>
      ) : null}

      <Section title="Name und Adressen">
        <p className="text-sm text-muted">
          Die Kasse füllt diese Angaben vor. Bereits aufgegebene Bestellungen ändern sich nicht.
        </p>
        <ProfileForm profile={account} countries={countries} />
      </Section>

      <Section title="Passwort ändern">
        <PasswordForm initial={false} needsCurrent={!freshLink} next={null} />
      </Section>

      <Section title="Konto schließen">
        <p className="text-sm text-muted">
          Dein Passwort wird gelöscht und du wirst auf allen Geräten abgemeldet. Bestellungen und
          Rechnungen bleiben bei {front.shop.name}, weil sie aufbewahrt werden müssen. Ein neues
          Konto kannst du jederzeit wieder anlegen.
        </p>
        <CloseAccountForm />
      </Section>
    </div>
  );
}
