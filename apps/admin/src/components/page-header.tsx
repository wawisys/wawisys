import type { ReactNode } from "react";

export function PageHeader({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <header className="mb-6 flex flex-wrap items-center justify-between gap-3">
      <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
      {children ? <div className="flex flex-wrap items-center gap-2">{children}</div> : null}
    </header>
  );
}

/** Platzhalter für Module, die in einer späteren Phase kommen. */
export function ComingSoon({ phase, children }: { phase: string; children: ReactNode }) {
  return (
    <div className="rounded-card border border-dashed border-border p-8 text-center">
      <p className="text-sm text-muted">{children}</p>
      <p className="mt-2 text-xs uppercase tracking-wide text-muted">Kommt in {phase}</p>
    </div>
  );
}
