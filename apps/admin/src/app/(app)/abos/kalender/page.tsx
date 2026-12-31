import type { Metadata } from "next";
import Link from "next/link";
import { atBerlinDay, berlinDay, paymentCalendar, withTenant } from "@wawisys/db";
import { formatPrice } from "@wawisys/db/catalog";
import { Badge, Card, cn, type BadgeTone } from "@wawisys/ui";
import { PageHeader } from "@/components/page-header";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/session";

export const metadata: Metadata = { title: "Zahlungskalender" };

const KIND: Record<string, { label: string; tone: BadgeTone }> = {
  planned: { label: "geplant", tone: "neutral" },
  open: { label: "offen", tone: "info" },
  paid: { label: "bezahlt", tone: "brand" },
  failed: { label: "gescheitert", tone: "danger" },
  skipped: { label: "ausgefallen", tone: "warning" },
};

const DAY = 24 * 60 * 60 * 1000;
const NOON = new Date("2026-01-01T11:00:00Z");

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

/** Montag der Berliner Woche eines Tages, als „JJJJ-MM-TT“ */
function mondayOf(date: Date): string {
  const weekday = new Intl.DateTimeFormat("en-US", {
    weekday: "short",
    timeZone: "Europe/Berlin",
  }).format(date);
  return berlinDay(new Date(date.getTime() - WEEKDAYS.indexOf(weekday) * DAY));
}

/** Monat („2026-11“) oder Woche ab Montag; Standard: dieser Monat */
function range(params: { monat?: string; woche?: string }) {
  if (params.woche && /^\d{4}-\d{2}-\d{2}$/.test(params.woche)) {
    const start = atBerlinDay(params.woche, NOON) ?? new Date();
    return {
      mode: "woche" as const,
      start,
      end: new Date(start.getTime() + 7 * DAY),
      key: params.woche,
    };
  }
  const today = berlinDay(new Date());
  const month =
    params.monat && /^\d{4}-\d{2}$/.test(params.monat) ? params.monat : today.slice(0, 7);
  const [y, m] = month.split("-").map(Number) as [number, number];
  const next = m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, "0")}`;
  return {
    mode: "monat" as const,
    start: atBerlinDay(`${month}-01`, new Date("2026-01-01T00:00:00Z"))!,
    end: atBerlinDay(`${next}-01`, new Date("2026-01-01T00:00:00Z"))!,
    key: month,
  };
}

function shift(mode: "monat" | "woche", key: string, by: number): string {
  if (mode === "woche") {
    const d = atBerlinDay(key, NOON)!;
    return `woche=${berlinDay(new Date(d.getTime() + by * 7 * DAY))}`;
  }
  const [y, m] = key.split("-").map(Number) as [number, number];
  const index = y * 12 + (m - 1) + by;
  return `monat=${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, "0")}`;
}

/** Zahlungskalender (Sprint S5): kommende, offene, übersprungene, gescheiterte Abbuchungen */
export default async function CalendarPage({
  searchParams,
}: {
  searchParams: Promise<{ monat?: string; woche?: string }>;
}) {
  const { tenant } = await requirePermission("subscriptions:read");
  const r = range(await searchParams);
  const days = await withTenant(db, tenant.tenantId, (tx) => paymentCalendar(tx, r.start, r.end));
  const total = days.reduce((s, d) => s + d.sum, 0);
  const title =
    r.mode === "monat"
      ? r.start.toLocaleDateString("de-DE", {
          month: "long",
          year: "numeric",
          timeZone: "Europe/Berlin",
        })
      : `Woche ab ${r.start.toLocaleDateString("de-DE", { dateStyle: "medium", timeZone: "Europe/Berlin" })}`;
  const monday = mondayOf(new Date());

  return (
    <>
      <PageHeader title="Zahlungskalender" />
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Link
          href={`/abos/kalender?${shift(r.mode, r.key, -1)}`}
          className="inline-flex min-h-11 items-center rounded-control bg-brand px-4 text-sm font-medium text-brand-contrast"
        >
          ← Zurück
        </Link>
        <p className="min-w-40 flex-1 text-center font-medium">{title}</p>
        <Link
          href={`/abos/kalender?${shift(r.mode, r.key, 1)}`}
          className="inline-flex min-h-11 items-center rounded-control bg-brand px-4 text-sm font-medium text-brand-contrast"
        >
          Weiter →
        </Link>
      </div>
      <div className="mb-4 flex gap-2">
        <Link
          href="/abos/kalender"
          className={cn(
            "inline-flex min-h-11 items-center rounded-full border px-4 text-sm",
            r.mode === "monat"
              ? "border-brand bg-brand-soft font-medium text-brand"
              : "border-border bg-surface",
          )}
        >
          Monat
        </Link>
        <Link
          href={`/abos/kalender?woche=${monday}`}
          className={cn(
            "inline-flex min-h-11 items-center rounded-full border px-4 text-sm",
            r.mode === "woche"
              ? "border-brand bg-brand-soft font-medium text-brand"
              : "border-border bg-surface",
          )}
        >
          Woche
        </Link>
        <p className="ml-auto self-center text-sm text-muted">
          Summe <span className="font-semibold text-text tabular-nums">{formatPrice(total)}</span>
        </p>
      </div>
      {days.length === 0 ? (
        <Card className="text-center">
          <p className="text-muted">Keine Abbuchungen in diesem Zeitraum.</p>
        </Card>
      ) : (
        <ul className="space-y-3">
          {days.map((d) => (
            <li key={d.day}>
              <Card className="space-y-2 p-4">
                <div className="flex items-baseline justify-between gap-3">
                  <h2 className="font-medium">
                    {atBerlinDay(d.day, NOON)!.toLocaleDateString("de-DE", {
                      weekday: "long",
                      day: "numeric",
                      month: "long",
                      timeZone: "Europe/Berlin",
                    })}
                  </h2>
                  <span className="font-semibold tabular-nums">{formatPrice(d.sum)}</span>
                </div>
                <ul className="divide-y divide-border text-sm">
                  {d.entries.map((e, i) => (
                    <li
                      key={`${e.contractId}-${i}`}
                      className="flex items-center justify-between gap-3 py-2"
                    >
                      <Link
                        href={`/abos/${e.contractId}`}
                        className="min-h-11 content-center hover:underline"
                      >
                        Abo {e.number} · {e.name}
                      </Link>
                      <span className="flex items-center gap-2">
                        <Badge tone={KIND[e.kind]!.tone}>{KIND[e.kind]!.label}</Badge>
                        <span className="tabular-nums">
                          {e.amount !== null ? formatPrice(e.amount) : "–"}
                        </span>
                      </span>
                    </li>
                  ))}
                </ul>
              </Card>
            </li>
          ))}
        </ul>
      )}
      <p className="mt-4 text-xs text-muted">
        Beträge künftiger Lieferungen nach heutigem Stand (Staffel, Versand, angekündigte Preise).
        Ausgefallene und gescheiterte zählen nicht zur Summe.
      </p>
    </>
  );
}
