import { Download as DownloadIcon } from "lucide-react";
import { signDownload, type Download } from "@wawisys/db";
import { env } from "@/lib/env";

/*
 * Gekaufte Dateien (S8 Schritt 3) mit frisch signierten Links – jeder Aufruf der Seite erneuert
 * sie, der einzelne Link gilt 24 Stunden.
 */

function size(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / 1024 / 1024).toLocaleString("de-DE", { maximumFractionDigits: 1 })} MB`;
}

const DATE = new Intl.DateTimeFormat("de-DE", { dateStyle: "long", timeZone: "Europe/Berlin" });

export function DownloadList({
  base,
  downloads,
  showProduct = false,
}: {
  base: string;
  downloads: Download[];
  /** Artikelname dazuschreiben (Kundenportal: Dateien aus mehreren Bestellungen) */
  showProduct?: boolean;
}) {
  return (
    <ul className="divide-y divide-border rounded-card border border-border">
      {downloads.map((d) => {
        const { expires, sig } = signDownload(env.PAYMENT_SECRET, d.orderId, d.fileId);
        return (
          <li key={d.fileId} className="flex items-center justify-between gap-3 p-3 text-sm">
            <span className="min-w-0">
              <span className="block font-medium">{d.name}</span>
              <span className="block text-xs text-muted">
                {[
                  showProduct ? d.productTitle : null,
                  d.releasedAt ? `Ausgabe vom ${DATE.format(d.releasedAt)}` : null,
                  size(d.size),
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </span>
            </span>
            <a
              href={`${base}/download/${d.orderId}/${d.fileId}?bis=${expires}&sig=${sig}`}
              className="inline-flex min-h-11 shrink-0 items-center gap-2 rounded-button border-2 border-text px-4 font-medium"
              rel="nofollow"
            >
              <DownloadIcon aria-hidden className="size-4" />
              Herunterladen
            </a>
          </li>
        );
      })}
    </ul>
  );
}
