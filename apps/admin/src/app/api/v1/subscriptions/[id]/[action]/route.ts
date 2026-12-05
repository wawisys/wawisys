import { z } from "zod";
import { atBerlinDay } from "@wawisys/db/subscriptions";
import { apiError, apiJson, authenticate, readJson } from "@/lib/api/context";
import { zodDetails } from "@/lib/api/schemas";
import {
  runSubscriptionOp,
  SubscriptionOpError,
  type SubscriptionOp,
} from "@/lib/subscription-ops";

type Params = { params: Promise<{ id: string; action: string }> };

/** „2026-11-20“ (9 Uhr deutscher Zeit) oder ISO-Zeitpunkt */
const when = z
  .string()
  .trim()
  .transform((v, ctx) => {
    const date = /^\d{4}-\d{2}-\d{2}$/.test(v)
      ? atBerlinDay(v, new Date("2026-01-01T08:00:00Z"))
      : new Date(v);
    if (!date || Number.isNaN(date.getTime())) {
      ctx.addIssue({ code: "custom", message: "Datum als JJJJ-MM-TT oder ISO 8601 angeben." });
      return z.NEVER;
    }
    return date;
  });

const bodies = {
  pause: z.object({ until: when.optional() }),
  resume: z.object({ next_delivery_at: when.optional() }),
  skip: z.object({}),
  cancel: z.object({
    mode: z.enum(["next", "now"], "mode: next oder now.").default("next"),
    reason: z.string("reason: Text.").max(2000, "reason: höchstens 2000 Zeichen.").optional(),
  }),
} as const;

/**
 * POST /api/v1/subscriptions/{id}/pause | resume | skip | cancel (S9). Wirkt wie die Knöpfe im
 * Admin, im Namen der Person, die den Schlüssel angelegt hat; Kunden bekommen dieselben Mails.
 */
export async function POST(request: Request, { params }: Params) {
  const { id, action } = await params;
  if (!Object.hasOwn(bodies, action))
    return apiError(404, "not_found", "Unbekannte Aktion (pause, resume, skip, cancel).");
  const ctx = await authenticate(request, "subscriptions:write");
  if (ctx instanceof Response) return ctx;
  const contractId = z.uuid().safeParse(id);
  if (!contractId.success) return apiError(404, "not_found", "Abo nicht gefunden.");
  const raw =
    request.headers.get("content-length") === "0" ? {} : ((await readJson(request)) ?? {});
  const parsed = bodies[action as keyof typeof bodies].safeParse(raw);
  if (!parsed.success)
    return apiError(422, "invalid", "Ungültige Eingabe.", zodDetails(parsed.error));
  const b = parsed.data as Record<string, unknown>;
  const op: SubscriptionOp =
    action === "pause"
      ? { action: "pause", until: b.until as Date | undefined }
      : action === "resume"
        ? { action: "resume", next: b.next_delivery_at as Date | undefined }
        : action === "skip"
          ? { action: "skip" }
          : {
              action: "cancel",
              mode: b.mode as "next" | "now",
              reason: b.reason as string | undefined,
            };
  try {
    const data = await runSubscriptionOp(ctx.tenantId, `api:${ctx.keyId}`, contractId.data, op);
    return data ? apiJson({ data }) : apiError(404, "not_found", "Abo nicht gefunden.");
  } catch (error) {
    if (error instanceof SubscriptionOpError) {
      const status = error.code === "not_found" ? 404 : error.code === "forbidden" ? 403 : 409;
      return apiError(status, error.code, error.message);
    }
    throw error;
  }
}
