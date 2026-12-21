import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { operatorTenants, operatorUsers } from "@wawisys/db";
import { Alert, Badge, Card } from "@wawisys/ui";
import { db } from "@/lib/db";
import { requireOperator } from "@/lib/operator";
import { BlockTenantForm, DeleteTenantForm, TenantPlanForm, UnblockTenantForm } from "../../forms";
import { day, dayTime, tarifText } from "../../format";

const ROLE_LABELS: Record<string, string> = {
  owner: "Inhaber",
  admin: "Admin",
  warehouse: "Lager",
  shipping: "Versand",
  accounting: "Buchhaltung",
  support: "Support",
};

export default async function OperatorTenantPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ hinweis?: string; abos?: string }>;
}) {
  const session = await requireOperator();
  const { hinweis, abos } = await searchParams;
  const resumed = Number(abos) || 0;
  const notice =
    hinweis === "gesperrt"
      ? "Firma gesperrt, der Inhaber hat eine Mail bekommen."
      : hinweis === "entsperrt"
        ? `Sperre aufgehoben, der Inhaber hat eine Mail bekommen.${resumed === 1 ? " 1 überfälliges Abo läuft ab heute weiter." : resumed > 1 ? ` ${resumed} überfällige Abos laufen ab heute weiter.` : ""}`
        : hinweis === "intern"
          ? "Die Firma ist jetzt intern: kein Abo nötig, keine Grenzen, „Shop eröffnen“ hakt den Tarif ab."
          : hinweis === "extern"
            ? "Die Firma braucht wieder ein Abo."
            : null;
  const id = z.uuid().safeParse((await params).id);
  if (!id.success) notFound();
  const [[t], members] = await Promise.all([
    operatorTenants(db, session.user.id, { tenantId: id.data, limit: 1 }),
    operatorUsers(db, session.user.id, { tenantId: id.data }),
  ]);
  if (!t) notFound();

  return (
    <div className="space-y-4">
      <Link href="/betrieb" className="inline-flex min-h-11 items-center text-sm text-brand">
        ← Alle Firmen
      </Link>
      {notice ? <Alert tone="success">{notice}</Alert> : null}
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="text-xl font-semibold">{t.name}</h1>
        {t.blockedAt ? <Badge tone="danger">gesperrt</Badge> : null}
      </div>

      <Card className="space-y-1 p-4 text-sm">
        <p>
          <span className="text-muted">Adresse:</span> <span className="font-mono">{t.slug}</span>
          .wawisys.com{t.domains ? ` · ${t.domains}` : ""}
        </p>
        <p>
          <span className="text-muted">Tarif:</span> {tarifText(t.plan, t.tarif, t.tarifStatus)} ·{" "}
          <span className="text-muted">Shop:</span>{" "}
          {t.shopStatus === "live" ? "online" : "im Aufbau"}
        </p>
        <p>
          <span className="text-muted">Kennzahlen:</span> {t.products} Artikel · {t.orders30d}{" "}
          {t.orders30d === 1 ? "Bestellung" : "Bestellungen"} (30 Tage) · zuletzt aktiv{" "}
          {day(t.lastActivity)} · angelegt {day(t.createdAt)}
        </p>
        {t.blockedAt ? (
          <p className="text-danger">
            Gesperrt seit {dayTime(t.blockedAt)} – Grund: {t.blockedReason}
          </p>
        ) : null}
      </Card>

      <Card className="space-y-2 p-4">
        <h2 className="font-medium">Mitglieder</h2>
        <ul className="divide-y divide-border text-sm">
          {members.map((m) => (
            <li key={m.userId} className="flex flex-wrap items-center gap-x-2 py-2">
              <span className="font-medium">{m.name}</span>
              <a href={`mailto:${m.email}`} className="break-all underline underline-offset-2">
                {m.email}
              </a>
              <Badge tone="neutral">{ROLE_LABELS[m.role ?? ""] ?? m.role}</Badge>
              {m.blockedAt ? <Badge tone="danger">gesperrt</Badge> : null}
              <span className="text-muted">zuletzt {day(m.lastSeen)}</span>
              <Link
                href={`/betrieb/personen?q=${encodeURIComponent(m.email)}`}
                className="inline-flex min-h-11 items-center text-brand"
              >
                Person verwalten
              </Link>
            </li>
          ))}
        </ul>
      </Card>

      <Card className="space-y-3 p-4">
        <h2 className="font-medium">Interne Firma</h2>
        <p className="text-sm text-muted">
          {t.plan === "internal"
            ? "Die Firma ist intern: kostenlos, ohne Abo und ohne Grenzen. Zurück auf „mit Abo“ greifen wieder Tarif und Grenzen – ohne Abo lässt sich der Shop dann nicht mehr neu eröffnen."
            : "Für Shops, die wawisys selbst gehören: kostenlos, ohne Abo, ohne Grenzen. Nicht möglich, solange ein Abo läuft – erst bei PayPal kündigen."}
        </p>
        <TenantPlanForm id={t.tenantId} internal={t.plan === "internal"} />
      </Card>

      <Card className="space-y-3 p-4">
        <h2 className="font-medium">{t.blockedAt ? "Sperre aufheben" : "Firma sperren"}</h2>
        {t.blockedAt ? (
          <>
            <p className="text-sm text-muted">
              Shop, Admin, Schlüssel und Claude gehen wieder. Abos, die während der Sperre fällig
              waren, laufen ab jetzt im Takt weiter – ohne Nachlieferung und ohne Nachbuchung.
            </p>
            <UnblockTenantForm id={t.tenantId} name={t.name} />
          </>
        ) : (
          <>
            <p className="text-sm text-muted">
              Der Shop zeigt „vorübergehend nicht erreichbar“, Mitglieder sehen im Admin nur einen
              Hinweis, API-Schlüssel und Claude ruhen, Abos der Kunden ruhen (nichts wird
              abgebucht). Der Inhaber bekommt eine Mail mit dem Grund.
            </p>
            <BlockTenantForm id={t.tenantId} />
          </>
        )}
      </Card>

      <Card className="space-y-3 p-4">
        <h2 className="font-medium">Firma löschen</h2>
        <p className="text-sm text-muted">
          Endgültig, mit allen Artikeln, Bestellungen, Kunden, Dateien und dem Archiv aus
          weclapp/plentyONE. Nicht möglich bei echten Rechnungen (10 Jahre Aufbewahrung – dann
          sperren), laufendem Tarif oder eigener Domain.
        </p>
        <DeleteTenantForm id={t.tenantId} name={t.name} />
      </Card>
    </div>
  );
}
