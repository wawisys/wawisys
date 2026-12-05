"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check, X } from "lucide-react";
import { setDiscountCodeAction } from "@/app/site/[key]/cart-actions";
import { cx } from "@/lib/cx";
import type { CartView } from "@/lib/cart";

/*
 * Rabattcode im Warenkorb und in der Kasse (P2). Gespeichert wird am Korb; ob er gilt und was er
 * bringt, rechnet der Server bei jeder Anzeige neu (router.refresh()).
 */
export function DiscountField({ discount }: { discount: CartView["discount"] }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState("");

  const save = (code: string) =>
    startTransition(async () => {
      await setDiscountCodeAction(code);
      setValue("");
      setOpen(false);
      router.refresh();
    });

  if (discount) {
    return (
      <div className={cx("space-y-1 text-sm", pending && "opacity-60")} aria-live="polite">
        <div className="flex items-center justify-between gap-2">
          <p className="flex min-w-0 items-center gap-1.5">
            {discount.problem ? null : <Check aria-hidden className="size-4 text-success" />}
            <span className="truncate">
              Rabattcode <span className="font-mono font-medium">{discount.code}</span>
              {discount.label ? ` (${discount.label})` : ""}
            </span>
          </p>
          <button
            type="button"
            disabled={pending}
            onClick={() => save("")}
            className="inline-flex min-h-11 shrink-0 items-center gap-1 px-2 text-muted hover:text-danger"
          >
            <X aria-hidden className="size-4" />
            Entfernen
          </button>
        </div>
        {discount.problem ? (
          <p className="text-xs font-medium text-danger">{discount.problem}</p>
        ) : null}
      </div>
    );
  }

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="min-h-11 text-sm font-medium text-brand underline-offset-4 hover:underline"
      >
        Rabattcode eingeben
      </button>
    );
  }

  return (
    <form
      className="flex gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (value.trim()) save(value);
      }}
    >
      <label className="min-w-0 flex-1">
        <span className="sr-only">Rabattcode</span>
        <input
          autoFocus
          value={value}
          onChange={(e) => setValue(e.target.value)}
          maxLength={40}
          autoCapitalize="characters"
          autoComplete="off"
          spellCheck={false}
          placeholder="Rabattcode"
          className="min-h-11 w-full rounded-control border border-border bg-surface px-3 text-base uppercase sm:text-sm"
        />
      </label>
      <button
        type="submit"
        disabled={pending || !value.trim()}
        className="min-h-11 shrink-0 rounded-button border border-border px-4 text-sm font-medium disabled:opacity-50"
      >
        Einlösen
      </button>
    </form>
  );
}
