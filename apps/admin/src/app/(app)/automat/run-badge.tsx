import { RUN_STATUS_LABELS, type RunStatus } from "@wawisys/db";
import { Badge, type BadgeTone } from "@wawisys/ui";

const TONE: Record<RunStatus, BadgeTone> = {
  planned: "neutral",
  prepared: "info",
  awaiting_approval: "warning",
  approved: "brand",
  live: "brand",
  ended: "neutral",
  skipped: "neutral",
  failed: "danger",
  stopped: "danger",
};

/** Zustand eines Laufs des KI Automaten */
export function RunBadge({ status }: { status: RunStatus }) {
  return <Badge tone={TONE[status]}>{RUN_STATUS_LABELS[status]}</Badge>;
}
