import { LEGAL_URLS } from "@wawisys/legal";
import { Button } from "@wawisys/ui";
import { acceptLegalAction } from "./actions";

/** Bestätigung eines neuen Stands – dieselbe Formulierung wie bei der Registrierung */
export function AcceptForm() {
  return (
    <form action={acceptLegalAction} className="space-y-3">
      <label className="flex min-h-11 cursor-pointer items-start gap-3 text-sm">
        <input
          type="checkbox"
          name="acceptTerms"
          required
          className="mt-0.5 size-5 shrink-0 accent-brand"
        />
        <span>
          Ich akzeptiere die{" "}
          <a href={LEGAL_URLS.terms} target="_blank" rel="noreferrer" className="underline">
            AGB
          </a>{" "}
          einschließlich des{" "}
          <a href={LEGAL_URLS.dpa} target="_blank" rel="noreferrer" className="underline">
            Auftragsverarbeitungsvertrags
          </a>{" "}
          und bestätige, als Unternehmer zu handeln.
        </span>
      </label>
      <Button type="submit">Bestätigen</Button>
    </form>
  );
}
