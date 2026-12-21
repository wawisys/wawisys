import Link from "next/link";
import { ArrowRight, LayoutTemplate } from "lucide-react";
import { cn } from "@wawisys/ui";

/**
 * Einstieg in den Shop-Editor (Seiten-Baukasten, Phase W) – farbig ganz oben auf „Shop gestalten“,
 * damit niemand ihn zwischen Farben und Schriften suchen muss (Len, 21.12.).
 */
export function EditorBanner() {
  return (
    <section
      aria-labelledby="shop-editor-titel"
      className="flex flex-col gap-4 rounded-card bg-brand p-5 text-brand-contrast sm:flex-row sm:items-center sm:justify-between sm:p-6"
    >
      <div className="flex items-start gap-4">
        <span className="hidden size-12 shrink-0 place-items-center rounded-control bg-brand-contrast/15 sm:grid">
          <LayoutTemplate aria-hidden className="size-6" />
        </span>
        <div className="space-y-1">
          <h2 id="shop-editor-titel" className="text-lg font-semibold">
            Shop-Editor
          </h2>
          <p className="text-sm opacity-90">
            Startseite, Landingpages, Kopf- und Fußbereich aus Abschnitten bauen – mit Live-Vorschau
            für Desktop und Handy.
          </p>
        </div>
      </div>
      <Link
        href="/einstellungen/shop/seiten"
        className={cn(
          "inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-control px-5 text-sm font-semibold transition",
          "bg-surface text-brand-text hover:bg-brand-soft focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-contrast",
        )}
      >
        Shop-Editor öffnen
        <ArrowRight aria-hidden className="size-4" />
      </Link>
    </section>
  );
}
