import type { Metadata } from "next";
import Link from "next/link";
import { INDEPENDENT_SERVICES, LEGAL_VERSIONS, SUBPROCESSORS, versionLabel } from "@wawisys/legal";
import { LegalPage } from "@/components/legal-page";

export const metadata: Metadata = {
  title: "Unterauftragsverarbeiter",
  robots: { index: false, follow: true },
  alternates: { canonical: "/unterauftragsverarbeiter" },
};

const LINK = "text-brand-text underline underline-offset-2";

/*
 * ENTWURF – vor Livegang anwaltlich prüfen lassen (LEGAL_TODO.md).
 * AVV Anlage 2. Liste aus @wawisys/legal; Änderungen 30 Tage vorher ankündigen (AVV Abschnitt 7).
 */
export default function Subprocessors() {
  return (
    <LegalPage title="Unterauftragsverarbeiter">
      <p>
        Diese Unternehmen verarbeiten in unserem Auftrag Daten, die wir für Händler nach dem{" "}
        <Link href="/avv" className={LINK}>
          Auftragsverarbeitungsvertrag
        </Link>{" "}
        verarbeiten. Neue oder geänderte Unterauftragsverarbeiter kündigen wir Inhabern mindestens
        30 Tage vorher per E-Mail an.
      </p>
      {SUBPROCESSORS.map((s) => (
        <section key={s.name} className="rounded-card border border-border bg-surface p-4">
          <h2 className="!mt-0">{s.name}</h2>
          <dl className="mt-2 grid gap-x-4 gap-y-1 text-sm sm:grid-cols-[10rem_1fr]">
            <dt className="font-medium text-text">Sitz</dt>
            <dd>{s.sitz}</dd>
            <dt className="font-medium text-text">Zweck</dt>
            <dd>{s.zweck}</dd>
            <dt className="font-medium text-text">Datenstandort</dt>
            <dd>{s.datenstandort}</dd>
            <dt className="font-medium text-text">Drittland</dt>
            <dd>{s.transfer}</dd>
          </dl>
        </section>
      ))}

      <h2>Eigenständige Dienste</h2>
      <p>
        Diese Dienste sind keine Unterauftragsverarbeiter von wawisys: Der Händler beauftragt sie
        selbst oder sie betreffen nur die Abrechnung zwischen uns und dem Händler.
      </p>
      <ul className="list-disc space-y-2 pl-5">
        {INDEPENDENT_SERVICES.map((s) => (
          <li key={s.name}>
            <b className="text-text">{s.name}</b> – {s.wann}. {s.rolle}
          </li>
        ))}
      </ul>
      <p className="text-sm">Stand: {versionLabel(LEGAL_VERSIONS.dpa)}</p>
    </LegalPage>
  );
}
