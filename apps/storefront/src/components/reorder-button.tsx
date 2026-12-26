"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { RotateCcw } from "lucide-react";
import { reorderAction, type ReorderState } from "@/app/site/[key]/wishlist-actions";
import { useCart } from "./cart";

/**
 * „Erneut bestellen“ (Sprint C13): legt die Positionen der Bestellung zu heutigen Preisen in den
 * Warenkorb und öffnet ihn. Was nicht mehr geht, steht darunter.
 */
export function ReorderButton({ token, compact = false }: { token: string; compact?: boolean }) {
  const [state, setState] = useState<ReorderState>(null);
  const [pending, start] = useTransition();
  const router = useRouter();
  const { open } = useCart();
  return (
    <div className="space-y-2">
      <button
        type="button"
        disabled={pending}
        onClick={() =>
          start(async () => {
            const result = await reorderAction(token);
            setState(result);
            if (result?.added) {
              router.refresh();
              open();
            }
          })
        }
        className={
          compact
            ? "inline-flex min-h-11 items-center gap-2 rounded-button border border-border px-3 text-sm font-medium hover:border-text disabled:opacity-60"
            : "inline-flex min-h-12 items-center gap-2 rounded-button border border-border px-4 font-medium hover:border-text disabled:opacity-60"
        }
      >
        <RotateCcw aria-hidden className="size-4" />
        {pending ? "Wird in den Warenkorb gelegt …" : "Erneut bestellen"}
      </button>
      {state ? (
        <div role="status" className="space-y-1 text-sm">
          <p>{state.message}</p>
          {state.notes.length > 0 ? (
            <ul className="list-disc space-y-0.5 pl-5 text-muted">
              {state.notes.map((n) => (
                <li key={n}>{n}</li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
