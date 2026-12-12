import { operatorLog } from "@wawisys/db";
import { Card } from "@wawisys/ui";
import { db } from "@/lib/db";
import { requireOperator } from "@/lib/operator";
import { dayTime } from "../format";

const ACTIONS: Record<string, string> = {
  tenant_blocked: "Firma gesperrt",
  tenant_unblocked: "Firma entsperrt",
  tenant_deleted: "Firma gelöscht",
  tenant_plan: "Tarif geändert",
  user_blocked: "Person gesperrt",
  user_unblocked: "Person entsperrt",
  user_deleted: "Person gelöscht",
};

/** Was im Betreiber-Bereich getan wurde – wer, wann, was, warum (Sprint B) */
export default async function OperatorLogPage() {
  const session = await requireOperator();
  const entries = await operatorLog(db, session.user.id, 200);
  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold">Protokoll</h1>
      {entries.length === 0 ? <p className="text-sm text-muted">Noch nichts geschehen.</p> : null}
      <ul className="space-y-2">
        {entries.map((e) => (
          <li key={e.id}>
            <Card className="space-y-1 p-3 text-sm">
              <p>
                <span className="font-medium">{ACTIONS[e.action] ?? e.action}</span>:{" "}
                {String(e.detail.name ?? e.detail.email ?? "")}
                {e.action === "tenant_plan"
                  ? ` (${e.detail.to === "internal" ? "jetzt intern" : "wieder mit Abo"})`
                  : ""}
              </p>
              <p className="text-muted">
                {dayTime(e.createdAt)} · {e.actorEmail}
                {e.reason ? ` · Grund: ${e.reason}` : ""}
              </p>
            </Card>
          </li>
        ))}
      </ul>
    </div>
  );
}
