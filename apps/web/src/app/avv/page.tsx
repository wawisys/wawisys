import type { Metadata } from "next";
import Link from "next/link";
import { avvDocument } from "@wawisys/legal";
import { LegalPage } from "@/components/legal-page";
import { LegalSections } from "@/components/legal-sections";

export const metadata: Metadata = {
  title: "Auftragsverarbeitung (AVV)",
  robots: { index: false, follow: true },
  alternates: { canonical: "/avv" },
};

const LINK = "text-brand-text underline underline-offset-2";

/*
 * ENTWURF – vor Livegang anwaltlich prüfen lassen (LEGAL_TODO.md).
 * AVV nach Art. 28 DSGVO, Text aus @wawisys/legal (dasselbe steht im PDF im Admin).
 */
export default function Avv() {
  const doc = avvDocument();
  return (
    <LegalPage title={doc.title}>
      <p>
        Dieser Vertrag ist Bestandteil der{" "}
        <Link href="/agb" className={LINK}>
          AGB
        </Link>
        . Händler schließen ihn bei der Registrierung ab; im Admin unter Einstellungen → Rechtliches
        gibt es ihn als PDF mit den eigenen Firmendaten.
      </p>
      <ul className="list-disc space-y-1 pl-5">
        {doc.parties.map((party) => (
          <li key={party}>{party}</li>
        ))}
      </ul>
      <LegalSections sections={doc.sections} />
      <LegalSections sections={doc.annexes} />
      <p className="text-sm">Stand: {doc.version}</p>
    </LegalPage>
  );
}
