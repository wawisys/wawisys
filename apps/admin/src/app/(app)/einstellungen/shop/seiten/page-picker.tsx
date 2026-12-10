"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";
import { Alert, Button, Input } from "@wawisys/ui";
import { createLandingPageAction } from "./actions";

/** Welche Seite gestaltet wird, und „Landingpage anlegen“ */
export function PagePicker({
  choices,
  current,
}: {
  choices: { id: string; label: string }[];
  current: string;
}) {
  const router = useRouter();
  const [adding, setAdding] = useState(false);
  const [title, setTitle] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <label htmlFor="seite" className="text-sm font-medium">
          Seite
        </label>
        <select
          id="seite"
          value={current}
          onChange={(e) =>
            router.push(
              e.target.value === "home"
                ? "/einstellungen/shop/seiten"
                : `/einstellungen/shop/seiten?seite=${e.target.value}`,
            )
          }
          className="min-h-11 min-w-0 flex-1 rounded-control border border-border bg-surface px-3 text-base sm:max-w-sm sm:text-sm"
        >
          {choices.map((c) => (
            <option key={c.id} value={c.id}>
              {c.label}
            </option>
          ))}
        </select>
        <Button variant="ghost" onClick={() => setAdding((a) => !a)} aria-expanded={adding}>
          <Plus aria-hidden className="size-4" />
          Landingpage anlegen
        </Button>
      </div>
      {adding ? (
        <form
          className="flex flex-wrap items-end gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            start(async () => {
              const r = await createLandingPageAction(title);
              if (r && !r.ok) setError(r.error);
            });
          }}
        >
          <div className="min-w-0 flex-1 space-y-1 sm:max-w-sm">
            <label htmlFor="neue-seite" className="block text-sm font-medium">
              Titel der Landingpage
            </label>
            <Input
              id="neue-seite"
              value={title}
              maxLength={120}
              onChange={(e) => setTitle(e.target.value)}
            />
          </div>
          <Button type="submit" disabled={pending || !title.trim()}>
            Anlegen
          </Button>
        </form>
      ) : null}
      {error ? <Alert tone="danger">{error}</Alert> : null}
    </div>
  );
}
