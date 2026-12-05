import type { ReactNode } from "react";

/*
 * Bausteine der Startseite: Abschnitt mit Rahmen, Überschrift, Mockup-Elemente. Mockups sind
 * HTML/CSS (keine Bilder) und stehen immer in einem aria-hidden-Container.
 */

export function Section({
  id,
  tone = "plain",
  className = "",
  children,
}: {
  id?: string;
  tone?: "plain" | "alt" | "ink";
  className?: string;
  children: ReactNode;
}) {
  const bg = { plain: "bg-surface", alt: "bg-surface-2", ink: "bg-ink text-ink-text" }[tone];
  return (
    <section id={id} className={`${bg} py-16 sm:py-20 ${className}`}>
      <div className="mx-auto max-w-6xl px-4">{children}</div>
    </section>
  );
}

export function Heading({ title, lead, ink }: { title: string; lead?: string; ink?: boolean }) {
  return (
    <>
      <h2 className="mb-3 text-[clamp(1.75rem,3vw,2.25rem)] font-semibold tracking-tight">
        {title}
      </h2>
      {lead ? (
        <p className={`mb-10 max-w-2xl ${ink ? "text-ink-muted" : "text-muted"}`}>{lead}</p>
      ) : null}
    </>
  );
}

export function Ticks({ items }: { items: readonly string[] }) {
  return (
    <ul className="flex flex-col gap-2.5">
      {items.map((item) => (
        <li key={item} className="flex gap-2.5">
          <span aria-hidden className="mt-2.5 size-1.5 flex-none rounded-full bg-brand" />
          <span>{item}</span>
        </li>
      ))}
    </ul>
  );
}

export function Logo() {
  return (
    <span className="flex items-center gap-2 text-[1.0625rem] font-bold tracking-tight">
      <span aria-hidden className="grid size-6 place-items-center rounded-[7px] bg-brand">
        <span className="size-2.5 rounded-[3px] border-2 border-brand-contrast" />
      </span>
      wawisys
    </span>
  );
}

/** Kleine Statusmarke im Mockup (Neu, Bezahlt, Versendet, niedriger Bestand) */
export function Pill({
  tone,
  children,
}: {
  tone: "new" | "paid" | "sent" | "low";
  children: ReactNode;
}) {
  const tones = {
    new: "bg-info/12 text-info-text",
    paid: "bg-brand-soft text-brand-text",
    sent: "border-border bg-surface-2 text-muted",
    low: "bg-warning/22 text-warning-text",
  };
  return (
    <span
      className={`inline-flex h-5 items-center whitespace-nowrap rounded-full border border-transparent px-2 text-[0.6875rem] font-medium ${tones[tone]}`}
    >
      {children}
    </span>
  );
}

/** Kachel mit Mockup-Inhalt (16:10), Hintergrund bg */
export function Mock({ wide, children }: { wide?: boolean; children: ReactNode }) {
  return (
    <div
      aria-hidden
      className={`flex flex-col gap-[6%] overflow-hidden rounded-xl border border-border bg-bg p-[6%] text-[0.6875rem] ${wide ? "aspect-video" : "aspect-[16/10]"}`}
    >
      {children}
    </div>
  );
}

/** Zeile im Mockup; `primary` zeigt sie als grünen Knopf */
export function MockRow({
  children,
  primary,
  className = "",
}: {
  children: ReactNode;
  primary?: boolean;
  className?: string;
}) {
  const look = primary
    ? "justify-center border-brand bg-brand font-semibold text-brand-contrast"
    : "justify-between border-border bg-surface";
  return (
    <div className={`flex items-center gap-2 rounded-md border px-2 py-1.5 ${look} ${className}`}>
      {children}
    </div>
  );
}

export function Bar({ delay, ink }: { delay?: string; ink?: boolean }) {
  return (
    <span
      className={`block h-1.5 overflow-hidden rounded-full border ${ink ? "border-ink-line bg-ink" : "border-border bg-surface-2"}`}
    >
      <i
        className={`bar-grow block h-full w-[70%] ${ink ? "bg-ink-brand" : "bg-brand"}`}
        style={delay ? { animationDelay: delay } : undefined}
      />
    </span>
  );
}
