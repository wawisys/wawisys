import Link from "next/link";
import { operatorStats, operatorTenants } from "@wawisys/db";
import { Badge, buttonClass, Card, Input } from "@wawisys/ui";
import { db } from "@/lib/db";
import { requireOperator } from "@/lib/operator";
import { day, tarifText } from "./format";

/**
 * Betreiber-Übersicht (Sprint B): Kennzahlen und Firmen mit Inhaber-Kontakt. Inhalte der Firmen
 * (Kunden, Bestellungen, Umsätze) sind hier bewusst nicht sichtbar.
 */
export default async function OperatorPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  const session = await requireOperator();
  const q = String((await searchParams).q ?? "").slice(0, 100);
  const [stats, rows] = await Promise.all([
    operatorStats(db, session.user.id),
    operatorTenants(db, session.user.id, { search: q }),
  ]);
  const tiles = [
    ["Firmen", stats.tenants],
    ["Personen", stats.users],
    ["Shops online", stats.liveShops],
    ["Bestellungen (7 Tage)", stats.orders7d],
    ["Bezahlte Tarife", stats.paidPlans],
    ["Gesperrt", stats.blockedTenants],
  ] as const;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold">Betreiber-Übersicht</h1>
        <p className="text-sm text-muted">
          Nur Kennzahlen und Inhaber-Kontakt je Firma – Kunden, Bestellungen und Umsätze der Firmen
          sind hier bewusst nicht sichtbar.
        </p>
      </div>

      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        {tiles.map(([label, value]) => (
          <li key={label}>
            <Card className="p-4">
              <p className="text-sm text-muted">{label}</p>
              <p className="text-2xl font-semibold">{value.toLocaleString("de-DE")}</p>
            </Card>
          </li>
        ))}
      </ul>

      <form className="flex flex-wrap gap-2" role="search">
        <Input
          name="q"
          defaultValue={q}
          placeholder="Name, Adresse, Domain oder E-Mail des Inhabers"
          aria-label="Firmen suchen"
          className="min-w-0 flex-1"
        />
        <button type="submit" className={buttonClass("primary")}>
          Suchen
        </button>
      </form>
      <p className="text-sm text-muted">
        {rows.length} {rows.length === 1 ? "Firma" : "Firmen"}
        {rows.length === 200 ? " (die neuesten 200 – bitte suchen)" : ""}
      </p>

      <ul className="space-y-3">
        {rows.map((t) => (
          <li key={t.tenantId}>
            <Card className="space-y-2 p-4">
              <div className="flex flex-wrap items-center gap-2">
                <Link
                  href={`/betrieb/firmen/${t.tenantId}`}
                  className="inline-flex min-h-11 items-center font-medium underline-offset-2 hover:underline"
                >
                  {t.name}
                </Link>
                <span className="font-mono text-xs text-muted">{t.slug}</span>
                {t.blockedAt ? <Badge tone="danger">gesperrt</Badge> : null}
                {t.shopStatus === "live" ? (
                  <Badge tone="brand">Shop online</Badge>
                ) : (
                  <Badge tone="neutral">Shop im Aufbau</Badge>
                )}
                <Badge tone="info">{tarifText(t.plan, t.tarif, t.tarifStatus)}</Badge>
              </div>
              <p className="text-sm break-words">
                {t.ownerName ?? "–"}
                {t.ownerEmail ? (
                  <>
                    {" · "}
                    <a href={`mailto:${t.ownerEmail}`} className="underline underline-offset-2">
                      {t.ownerEmail}
                    </a>
                  </>
                ) : null}
              </p>
              <p className="text-sm text-muted">
                {t.members} {t.members === 1 ? "Mitglied" : "Mitglieder"} · {t.products} Artikel ·{" "}
                {t.orders30d} {t.orders30d === 1 ? "Bestellung" : "Bestellungen"} (30 Tage) ·{" "}
                {t.domains ?? "keine eigene Domain"} · zuletzt aktiv {day(t.lastActivity)} ·
                angelegt {day(t.createdAt)}
              </p>
            </Card>
          </li>
        ))}
      </ul>
    </div>
  );
}
