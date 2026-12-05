import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/*
 * Frage 2 der Sicherheitsprüfung (26.10.2026) für den ganzen Admin: Jede Server-Action prüft auf
 * dem Server, wer sie aufruft (CLAUDE.md Regel 3). Eine neue Aktion ohne requirePermission,
 * requireTenant oder requireSession lässt diesen Test scheitern – Menüs blenden nur aus.
 */
const SRC = path.join(import.meta.dirname);
const GUARDS = /\b(requirePermission|requireTenant|requireSession|requireOperator|loadDraft)\(/;

// Absichtlich öffentlich: vor der Anmeldung, bzw. geprüft über den Einladungs-Token in der
// Datenbank (accept_invitation)
const PUBLIC = new Set([
  "app/(auth)/actions.ts:signInWithPassword",
  "app/(auth)/actions.ts:requestMagicLink",
  "app/(auth)/actions.ts:signUp",
  "app/(auth)/actions.ts:requestPasswordReset",
  "app/(auth)/actions.ts:resetPasswordWithToken",
  "app/(auth)/actions.ts:signOut",
  "app/(auth)/einladung/[token]/actions.ts:joinAction",
  "app/(auth)/einladung/[token]/actions.ts:createAccountAction",
]);

function files(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory()
      ? files(path.join(dir, e.name))
      : /\.tsx?$/.test(e.name)
        ? [path.join(dir, e.name)]
        : [],
  );
}

const actions = files(SRC)
  .filter((f) => readFileSync(f, "utf8").startsWith('"use server"'))
  .flatMap((f) => {
    const rel = path.relative(SRC, f);
    return readFileSync(f, "utf8")
      .split(/\n(?=export )/)
      .map((part) => ({ part, name: /^export async function (\w+)/.exec(part)?.[1] }))
      .filter((a): a is { part: string; name: string } => !!a.name)
      .map((a) => ({ id: `${rel}:${a.name}`, guarded: GUARDS.test(a.part) }));
  });

describe("Server-Actions", () => {
  it("es gibt welche (der Test findet sie)", () => {
    expect(actions.length).toBeGreaterThan(40);
  });

  it("jede nicht öffentliche Aktion prüft Anmeldung und Recht", () => {
    expect(actions.filter((a) => !a.guarded && !PUBLIC.has(a.id)).map((a) => a.id)).toEqual([]);
  });

  it("die Liste der öffentlichen Aktionen ist aktuell", () => {
    const ids = new Set(actions.map((a) => a.id));
    expect([...PUBLIC].filter((id) => !ids.has(id))).toEqual([]);
  });

  it("Tarif abschließen und kündigen verlangt billing:write", () => {
    const tariff = readFileSync(path.join(SRC, "app/(app)/einstellungen/tarif/actions.ts"), "utf8");
    const exported = tariff
      .split(/\n(?=export )/)
      .filter((p) => p.startsWith("export async function"));
    expect(exported.length).toBeGreaterThan(0);
    for (const part of exported) expect(part).toContain('requirePermission("billing:write")');
  });
});
