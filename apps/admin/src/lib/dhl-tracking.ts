import { dhlTrackingTenants, dueDhlTrackingLabels, saveDhlTracking, withTenant } from "@wawisys/db";
import { db } from "./db";
import { DhlError, trackDhlShipment, type DhlTrackingStatus } from "./dhl";
import { env } from "./env";

/*
 * Zustellstatus für DHL direkt (P1b Schritt 3). DHL schickt keine Meldungen wie der Sendcloud-
 * Webhook, also fragt wawisys die Sendungsverfolgung ab – sparsam, weil DHL anfangs nur 250
 * Abfragen am Tag und eine alle 5 Sekunden erlaubt: je Lauf (stündlich) höchstens
 * DHL_TRACKING_PER_HOUR Sendungen, jede höchstens alle 3 Stunden, nur 30 Tage lang.
 */

const RECHECK_MS = 3 * 60 * 60 * 1000;
const MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;
const PAUSE_MS = 5_000;

export interface TrackingRun {
  checked: number;
  delivered: number;
  failed: number;
}

export async function runDhlTracking(
  opts: {
    now?: Date;
    budget?: number;
    pauseMs?: number;
    track?: (trackingNumber: string) => Promise<DhlTrackingStatus | null>;
  } = {},
): Promise<TrackingRun> {
  const run: TrackingRun = { checked: 0, delivered: 0, failed: 0 };
  const track = opts.track ?? ((n: string) => trackDhlShipment(n));
  if (!opts.track && !env.DHL_API_KEY) return run;
  const now = opts.now ?? new Date();
  let budget = opts.budget ?? env.DHL_TRACKING_PER_HOUR;
  const pauseMs = opts.pauseMs ?? PAUSE_MS;
  const since = new Date(now.getTime() - MAX_AGE_MS);
  const checkedBefore = new Date(now.getTime() - RECHECK_MS);

  for (const tenantId of await dhlTrackingTenants(db, since)) {
    if (budget <= 0) break;
    const labels = await withTenant(db, tenantId, (tx) =>
      dueDhlTrackingLabels(tx, { since, checkedBefore, limit: budget }),
    );
    for (const label of labels) {
      if (run.checked + run.failed > 0 && pauseMs > 0)
        await new Promise((resolve) => setTimeout(resolve, pauseMs));
      budget--;
      let status: DhlTrackingStatus | null;
      try {
        status = await track(label.trackingNumber);
      } catch (error) {
        run.failed++;
        // Zu viele Abfragen oder Schlüssel ungültig: diesen Lauf beenden
        if (error instanceof DhlError && [401, 403, 429].includes(error.status)) return run;
        continue;
      }
      await withTenant(db, tenantId, (tx) => saveDhlTracking(tx, label.id, new Date(), status));
      run.checked++;
      if (status?.delivered) run.delivered++;
    }
  }
  return run;
}
