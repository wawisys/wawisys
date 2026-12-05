"use client";

import { useState, useTransition } from "react";
import { ThumbsDown, ThumbsUp } from "lucide-react";
import { voteReviewAction } from "@/app/site/[key]/review-actions";
import { cx } from "@/lib/cx";

/** „Hilfreich?“ – zählt sofort mit; der Server nimmt eine Stimme je Besucher */
export function ReviewVotes({
  reviewId,
  up,
  down,
}: {
  reviewId: string;
  up: number;
  down: number;
}) {
  // Eigene Stimme mit den Zählern von vorher: kommt die Seite danach frisch vom Server (das
  // Cookie löst das aus), steckt die Stimme schon in den Zählern und zählt nicht doppelt
  const [vote, setVote] = useState<{ value: 1 | -1; up: number; down: number } | null>(null);
  const [pending, startTransition] = useTransition();
  const cast = (value: 1 | -1) => {
    if (vote?.value === value) return;
    startTransition(async () => {
      if (await voteReviewAction(reviewId, value)) setVote({ value, up, down });
    });
  };
  const count = (value: 1 | -1) => {
    const server = value === 1 ? up : down;
    if (!vote || vote.up !== up || vote.down !== down) return server;
    return server + (vote.value === value ? 1 : 0);
  };
  return (
    <div className="flex items-center gap-1 text-sm text-muted">
      <span className="mr-1">Hilfreich?</span>
      {([1, -1] as const).map((value) => {
        const Icon = value === 1 ? ThumbsUp : ThumbsDown;
        return (
          <button
            key={value}
            type="button"
            disabled={pending}
            aria-pressed={vote?.value === value}
            aria-label={value === 1 ? "Ja, hilfreich" : "Nein, nicht hilfreich"}
            onClick={() => cast(value)}
            className={cx(
              "inline-flex min-h-11 min-w-11 items-center justify-center gap-1 rounded-full px-2",
              vote?.value === value && "text-brand",
            )}
          >
            <Icon aria-hidden className="size-4" />
            <span className="tabular-nums">{count(value)}</span>
          </button>
        );
      })}
    </div>
  );
}
