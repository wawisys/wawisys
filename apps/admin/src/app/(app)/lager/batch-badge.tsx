import { batchStatus, formatBestBefore } from "@wawisys/db/batches";
import { Badge } from "@wawisys/ui";

/** MHD mit Ampel: abgelaufen (rot), in 30 Tagen (gelb) */
export function BestBefore({ value, today }: { value: string | null; today: string }) {
  const status = batchStatus(value, today);
  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <span className="font-mono">{formatBestBefore(value)}</span>
      {status === "expired" ? (
        <Badge tone="danger">abgelaufen</Badge>
      ) : status === "soon" ? (
        <Badge tone="warning">läuft bald ab</Badge>
      ) : null}
    </span>
  );
}
