import { llmsTxt } from "@/lib/blog/feeds";

/** Übersicht für KI-Suchen (llmstxt.org) – wawisys in Kürze und alle Blogbeiträge */
export function GET() {
  return new Response(llmsTxt(), {
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "public, max-age=3600",
    },
  });
}
