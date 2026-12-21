import Link from "next/link";
import type { Job } from "@wawisys/db";
import { Alert, Card, Input } from "@wawisys/ui";
import { ConfirmButton } from "@/components/confirm-button";
import type { ArchiveReport } from "@/lib/jobs/archive-import";
import { startArchiveJobAction } from "./archive-actions";

const KIND_LABELS = { order: "Aufträge", invoice: "Rechnungen", credit_note: "Gutschriften" };

function defaults(now = new Date()) {
  const today = now.toLocaleDateString("sv-SE", { timeZone: "Europe/Berlin" });
  // Rechnungen sind 8 Jahre aufzubewahren (§ 147 AO), gerechnet ab Ende des Kalenderjahres
  return { from: `${Number(today.slice(0, 4)) - 8}-01-01`, to: today };
}

/** Umzug, Schritt „Archiv“ (Phase I): nur weclapp und plentyONE */
export function ArchiveCard({
  provider,
  label,
  job,
  error,
}: {
  provider: "weclapp" | "plenty";
  label: string;
  job: Job | null;
  error: string | null;
}) {
  const running = Boolean(job && (job.status === "queued" || job.status === "running"));
  const report = job?.status === "done" ? (job.result as unknown as ArchiveReport) : null;
  const progress = job?.progress as { processed?: number } | null;
  const period = defaults();
  return (
    <Card className="space-y-4">
      <h2 className="font-medium">Aufträge und Rechnungen als Archiv</h2>
      <p className="text-sm text-muted">
        Übernimmt Aufträge, Rechnungen und Gutschriften aus {label} mit der Original-PDF – zum
        Nachschlagen unter Bestellungen → Archiv und beim Kunden. Sie zählen nicht im Umsatz, im
        Bestand oder im DATEV-Export. Wiederholbar: ein zweiter Lauf aktualisiert, ohne doppelt
        anzulegen.
      </p>
      {error ? <Alert tone="danger">{error}</Alert> : null}
      {running ? (
        <p role="status" className="text-sm font-medium">
          Archiv wird übernommen … {progress?.processed ? `${progress.processed} Belege` : ""}
        </p>
      ) : (
        <form action={startArchiveJobAction} className="space-y-4">
          <input type="hidden" name="provider" value={provider} />
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block space-y-1">
              <span className="text-sm font-medium">Von</span>
              <Input name="von" type="date" required defaultValue={period.from} />
            </label>
            <label className="block space-y-1">
              <span className="text-sm font-medium">Bis</span>
              <Input name="bis" type="date" required defaultValue={period.to} />
            </label>
          </div>
          <p className="text-sm text-muted">
            Vorgewählt sind die letzten acht Jahre – so lange sind Rechnungen aufzubewahren. Viele
            Belege brauchen eine Weile, die Seite aktualisiert sich selbst.
          </p>
          <ConfirmButton question={`Aufträge und Rechnungen aus ${label} als Archiv übernehmen?`}>
            {report ? "Archiv erneut abgleichen" : "Archiv übernehmen"}
          </ConfirmButton>
        </form>
      )}
      {report ? (
        <div className="space-y-2 border-t border-border pt-4 text-sm">
          <p className="font-medium">
            Letzter Lauf ({report.from.split("-").reverse().join(".")} bis{" "}
            {report.to.split("-").reverse().join(".")})
          </p>
          <p>
            {Object.entries(KIND_LABELS)
              .map(([k, l]) => `${report.documents[k as keyof typeof KIND_LABELS] ?? 0} ${l}`)
              .join(" · ")}
          </p>
          <p className="text-muted">
            PDFs: {report.pdfs.stored} neu, {report.pdfs.kept} schon da, {report.pdfs.missing} ohne
            PDF{report.pdfs.failed ? `, ${report.pdfs.failed} fehlgeschlagen` : ""}
          </p>
          {report.errors.length > 0 ? (
            <ul className="list-disc space-y-1 pl-5 text-danger">
              {report.errors.slice(0, 20).map((e, i) => (
                <li key={i}>{e}</li>
              ))}
            </ul>
          ) : null}
          <Link
            href="/bestellungen/archiv"
            className="inline-flex min-h-11 items-center font-medium text-brand"
          >
            Zum Archiv
          </Link>
        </div>
      ) : null}
    </Card>
  );
}
