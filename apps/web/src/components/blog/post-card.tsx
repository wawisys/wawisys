import Link from "next/link";
import { formatDate, type BlogPost } from "@/lib/blog";

/** Karte für Übersicht und „Weiterlesen“ – die ganze Karte ist der Link */
export function PostCard({ post, heading = "h2" }: { post: BlogPost; heading?: "h2" | "h3" }) {
  const Heading = heading;
  return (
    <article className="relative flex flex-col gap-2 rounded-xl border border-border bg-surface p-5 transition-colors hover:border-brand">
      <p className="text-sm text-muted">
        <span className="font-medium text-brand">{post.kind}</span> ·{" "}
        <time dateTime={post.date}>{formatDate(post.date)}</time>
      </p>
      <Heading className="text-lg font-semibold tracking-tight">
        <Link href={`/blog/${post.slug}`} className="after:absolute after:inset-0">
          {post.title}
        </Link>
      </Heading>
      <p className="text-muted">{post.description}</p>
    </article>
  );
}
