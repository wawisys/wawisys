import Link from "next/link";
import { Alert } from "@wawisys/ui";
import { TARIFF_PATH } from "@/lib/billing";

/** Hinweis auf eine Grenze des Tarifs (T2), mit Weg zum Wechsel – nur, wer abrechnen darf, sieht den Link */
export function PlanNotice({
  children,
  canChange,
}: {
  children: React.ReactNode;
  canChange: boolean;
}) {
  return (
    <Alert tone="info">
      {children}{" "}
      {canChange ? (
        <Link href={TARIFF_PATH} className="font-medium underline underline-offset-2">
          Zum Abo-Tarif
        </Link>
      ) : (
        "Der Inhaber kann den Tarif wechseln."
      )}
    </Alert>
  );
}
