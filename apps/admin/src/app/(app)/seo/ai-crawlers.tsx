"use client";

import { useActionState } from "react";
import { Alert, Button, Card } from "@wawisys/ui";
import { setAiCrawlersAction, type SeoState } from "./actions";

/*
 * GEO: KI-Suchmaschinen (ChatGPT, Claude, Perplexity, Google Gemini …) lesen den Shop über eigene
 * Crawler. Ausgeschaltet sperrt robots.txt genau diese – Google und Bing bleiben unberührt.
 */
export function AiCrawlers({ allowed, origin }: { allowed: boolean; origin: string }) {
  const [state, save, saving] = useActionState<SeoState, FormData>(setAiCrawlersAction, {});
  return (
    <Card className="space-y-3" data-ai-crawlers>
      <h2 className="font-medium">KI-Suchmaschinen (GEO)</h2>
      <p className="text-sm text-muted">
        {allowed
          ? "ChatGPT, Claude, Perplexity und Googles KI dürfen den Shop lesen und Artikel empfehlen. "
          : "KI-Crawler sind gesperrt – KI-Assistenten empfehlen den Shop dann seltener. "}
        Der Shop stellt dafür automatisch{" "}
        <a
          href={`${origin}/llms.txt`}
          className="text-brand underline"
          target="_blank"
          rel="noreferrer"
        >
          llms.txt
        </a>{" "}
        bereit: eine Übersicht der wichtigsten Seiten für KI-Systeme.
      </p>
      <form action={save}>
        <input type="hidden" name="allowed" value={allowed ? "0" : "1"} />
        <Button type="submit" variant="secondary" disabled={saving}>
          {allowed ? "KI-Crawler sperren" : "KI-Crawler zulassen"}
        </Button>
      </form>
      {state.message ? <Alert tone="success">{state.message}</Alert> : null}
    </Card>
  );
}
