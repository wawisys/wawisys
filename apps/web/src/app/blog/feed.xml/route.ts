import { rssFeed } from "@/lib/blog/feeds";

export function GET() {
  return new Response(rssFeed(), {
    headers: {
      "Content-Type": "application/rss+xml; charset=utf-8",
      "Cache-Control": "public, max-age=3600",
    },
  });
}
