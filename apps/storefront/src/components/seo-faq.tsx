import { cleanFaq } from "@wawisys/db/seo";
import { JsonLd } from "@/components/json-ld";

/*
 * GEO (SEO-Bereich → Häufige Fragen): sichtbar als aufklappbare Liste und als FAQPage für Google
 * und KI-Suchmaschinen. Nur sichtbare Fragen stehen in den Daten – so verlangt es Google.
 */
export function SeoFaq({
  faq,
  className = "",
  center = true,
}: {
  faq: unknown;
  className?: string;
  /** false: linksbündig, wenn der Text darüber auch links steht */
  center?: boolean;
}) {
  const items = cleanFaq(faq);
  if (items.length === 0) return null;
  return (
    <section
      data-wws="seo-faq"
      className={`w-full max-w-3xl space-y-4 ${center ? "mx-auto" : ""} ${className}`}
    >
      <h2 className="font-display text-2xl font-semibold">Häufige Fragen</h2>
      <div className="divide-y divide-border rounded-card border border-border bg-surface">
        {items.map((item, i) => (
          <details key={i} className="group">
            <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-4 px-5 py-3 font-medium [&::-webkit-details-marker]:hidden">
              {item.q}
              <span
                aria-hidden
                className="text-xl leading-none text-muted transition-transform group-open:rotate-45"
              >
                +
              </span>
            </summary>
            <div className="space-y-3 px-5 pb-5 leading-relaxed text-text/90">
              {item.a.split(/\n\s*\n/).map((p, j) => (
                <p key={j} className="whitespace-pre-line">
                  {p}
                </p>
              ))}
            </div>
          </details>
        ))}
      </div>
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@type": "FAQPage",
          mainEntity: items.map((item) => ({
            "@type": "Question",
            name: item.q,
            acceptedAnswer: { "@type": "Answer", text: item.a },
          })),
        }}
      />
    </section>
  );
}
