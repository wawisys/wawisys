import { operatorUsers } from "@wawisys/db";
import { Alert, Badge, buttonClass, Card, Input } from "@wawisys/ui";
import { db } from "@/lib/db";
import { requireOperator } from "@/lib/operator";
import { BlockUserForm, DeleteUserForm, UnblockUserForm } from "../forms";
import { day, dayTime } from "../format";

const NOTICES: Record<string, string> = {
  gesperrt: "Person gesperrt und abgemeldet.",
  entsperrt: "Sperre aufgehoben.",
  geloescht: "Person gelöscht.",
};

/** Personen suchen, sperren, entsperren, löschen (Sprint B) */
export default async function OperatorUsersPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; hinweis?: string }>;
}) {
  const session = await requireOperator();
  const params = await searchParams;
  const q = String(params.q ?? "").slice(0, 100);
  const notice = NOTICES[params.hinweis ?? ""];
  const users = await operatorUsers(db, session.user.id, { search: q, limit: 100 });

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold">Personen</h1>
      {notice ? <Alert tone="success">{notice}</Alert> : null}
      <form className="flex flex-wrap gap-2" role="search">
        <Input
          name="q"
          defaultValue={q}
          placeholder="Name oder E-Mail"
          aria-label="Personen suchen"
          className="min-w-0 flex-1"
        />
        <button type="submit" className={buttonClass("primary")}>
          Suchen
        </button>
      </form>
      <p className="text-sm text-muted">
        {users.length} {users.length === 1 ? "Person" : "Personen"}
        {users.length === 100 ? " (die neuesten 100 – bitte suchen)" : ""}
      </p>
      <ul className="space-y-3">
        {users.map((u) => {
          const self = u.userId === session.user.id;
          return (
            <li key={u.userId}>
              <Card className="space-y-2 p-4">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-medium">{u.name}</span>
                  <a
                    href={`mailto:${u.email}`}
                    className="break-all text-sm underline underline-offset-2"
                  >
                    {u.email}
                  </a>
                  {!u.emailVerified ? <Badge tone="warning">nicht bestätigt</Badge> : null}
                  {u.blockedAt ? <Badge tone="danger">gesperrt</Badge> : null}
                  {self ? <Badge tone="info">du</Badge> : null}
                </div>
                <p className="text-sm text-muted">
                  {u.tenants ?? "keine Firma"} · zuletzt angemeldet {day(u.lastSeen)} · seit{" "}
                  {day(u.createdAt)}
                </p>
                {u.blockedAt ? (
                  <p className="text-sm text-danger">
                    Gesperrt seit {dayTime(u.blockedAt)} – Grund: {u.blockedReason}
                  </p>
                ) : null}
                {!self ? (
                  <details>
                    <summary className="inline-flex min-h-11 cursor-pointer items-center text-sm font-medium text-brand">
                      Verwalten
                    </summary>
                    <div className="space-y-4 pt-2">
                      {u.blockedAt ? (
                        <UnblockUserForm id={u.userId} email={u.email} />
                      ) : (
                        <BlockUserForm id={u.userId} />
                      )}
                      <div className="border-t border-border pt-4">
                        {u.ownerOf > 0 ? (
                          <p className="text-sm text-muted">
                            Löschen geht nicht, solange die Person Inhaber einer Firma ist – erst
                            die Firma löschen oder den Inhaber wechseln.
                          </p>
                        ) : (
                          <DeleteUserForm id={u.userId} email={u.email} />
                        )}
                      </div>
                    </div>
                  </details>
                ) : null}
              </Card>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
