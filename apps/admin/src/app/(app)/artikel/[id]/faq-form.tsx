"use client";

import { useActionState, useState } from "react";
import type { SeoFaqItem } from "@wawisys/db/seo";
import { Alert, Button } from "@wawisys/ui";
import { FaqEditor } from "@/components/faq-editor";
import { saveProductFaqAction } from "./faq-actions";

/** Häufige Fragen auf der Artikelseite – eigenes Formular, unabhängig vom Artikelformular */
export function ProductFaqForm({
  productId,
  initial,
}: {
  productId: string;
  initial: SeoFaqItem[];
}) {
  const [faq, setFaq] = useState(initial);
  const [state, save, saving] = useActionState(saveProductFaqAction, {});
  return (
    <form action={save}>
      <input type="hidden" name="productId" value={productId} />
      <input type="hidden" name="faq" value={JSON.stringify(faq)} />
      <FaqEditor items={faq} onChange={setFaq}>
        <div className="space-y-3">
          <Button type="submit" disabled={saving}>
            {saving ? "Speichert …" : "Fragen speichern"}
          </Button>
          {state.error ? <Alert tone="danger">{state.error}</Alert> : null}
          {state.notice ? <Alert tone="success">{state.notice}</Alert> : null}
        </div>
      </FaqEditor>
    </form>
  );
}
