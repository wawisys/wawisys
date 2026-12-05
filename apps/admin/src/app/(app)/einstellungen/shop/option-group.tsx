import type { ReactNode } from "react";

/** Auswahl als Kacheln (Radio), Touch-Ziel ≥ 44 px – für Layouts, Schriften, Ecken, Abstände */
export function OptionGroup({
  name,
  legend,
  options,
  value,
  columns = "sm:grid-cols-3",
}: {
  name: string;
  legend: string;
  options: { value: string; label: string; detail?: ReactNode }[];
  value: string;
  columns?: string;
}) {
  return (
    <fieldset className="space-y-2">
      <legend className="text-sm font-medium">{legend}</legend>
      <div className={`grid gap-2 ${columns}`}>
        {options.map((option) => (
          <label
            key={option.value}
            className="flex min-h-11 cursor-pointer items-start gap-3 rounded-control border border-border p-3 has-[:checked]:border-brand"
          >
            <input
              type="radio"
              name={name}
              value={option.value}
              defaultChecked={value === option.value}
              className="mt-1 size-4 accent-brand"
            />
            <span className="text-sm">
              <span className="block font-medium">{option.label}</span>
              {option.detail ? <span className="text-muted">{option.detail}</span> : null}
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
