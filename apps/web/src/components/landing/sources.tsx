import { SOURCES } from "@/lib/site";

/** Leiste „Umzug in einem Lauf von …“ – Quellsysteme als Text, keine fremden Logos */
export function Sources() {
  return (
    <div className="border-y border-border py-5.5">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-7 gap-y-2.5 px-4">
        <span className="mr-1 text-[0.8125rem] text-muted">Umzug in einem Lauf von</span>
        <ul className="contents">
          {SOURCES.map((source) => (
            <li key={source} className="font-semibold tracking-tight text-muted">
              {source}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
