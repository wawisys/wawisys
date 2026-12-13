import { ExternalLink } from "lucide-react";
import { buttonClass } from "@wawisys/ui";

/** „Vorschau“ im Kopf einer Seite: öffnet das Ergebnis im Shop in einem neuen Tab */
export function PreviewButton({ href, label = "Vorschau" }: { href: string; label?: string }) {
  return (
    <a href={href} target="_blank" rel="noreferrer" className={buttonClass("secondary")}>
      {label}
      <ExternalLink aria-hidden className="size-4" />
    </a>
  );
}
