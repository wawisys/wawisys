import type { Metadata } from "next";
import { WARRANTY_LABEL } from "@wawisys/db/warranty-notice";
import { WarrantyImage, WarrantyLink } from "@/components/warranty-notice";

export const metadata: Metadata = { title: WARRANTY_LABEL };

/** EU-Mitteilung zur gesetzlichen Gewährleistung, vollständig; verlinkt in der Fußzeile */
export default function WarrantyPage() {
  return (
    <article className="mx-auto max-w-3xl space-y-6 px-4 py-10">
      <h1 className="font-display text-3xl font-semibold tracking-tight">{WARRANTY_LABEL}</h1>
      <WarrantyImage className="w-full border border-border" />
      <p>
        Mehr zu deinen Rechten: <WarrantyLink />
      </p>
    </article>
  );
}
