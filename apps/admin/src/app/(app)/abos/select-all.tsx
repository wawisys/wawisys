"use client";

/** „Alle auswählen“ für die Massenaktion – hakt alle Abos der Liste im selben Formular an */
export function SelectAll({ form }: { form: string }) {
  return (
    <label className="flex min-h-11 items-center gap-2 text-sm">
      <input
        type="checkbox"
        className="size-5 accent-brand"
        onChange={(e) => {
          const checked = e.currentTarget.checked;
          document
            .querySelectorAll<HTMLInputElement>(`input[form="${form}"][name="ids"]`)
            .forEach((input) => {
              input.checked = checked;
            });
        }}
      />
      Alle auswählen
    </label>
  );
}
