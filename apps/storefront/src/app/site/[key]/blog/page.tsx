import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { listPublishedPosts, withTenant } from "@wawisys/db";
import { db } from "@/lib/db";
import { alternates, getFront, shopBase } from "@/lib/front";

/* Blog-Übersicht (U3): neueste Beiträge zuerst */

export async function generateMetadata(): Promise<Metadata> {
  return { title: "Blog", alternates: await alternates("/blog") };
}

const DATE = new Intl.DateTimeFormat("de-DE", { dateStyle: "long", timeZone: "Europe/Berlin" });

export default async function BlogPage({ params }: { params: Promise<{ key: string }> }) {
  const front = await getFront((await params).key);
  if (!front) notFound();
  const posts = await withTenant(db, front.shop.tenantId, (tx) => listPublishedPosts(tx));
  if (posts.length === 0) notFound();
  const base = await shopBase();
  return (
    <div className="mx-auto max-w-3xl space-y-8 px-4 py-10">
      <h1 className="font-display text-3xl font-semibold tracking-tight">Blog</h1>
      <ul className="space-y-6">
        {posts.map((post) => (
          <li key={post.id}>
            <Link href={`${base}/blog/${post.slug}`} className="group block space-y-2">
              {post.coverPath ? (
                // Titelbild aus dem eigenen Speicher
                // eslint-disable-next-line @next/next/no-img-element -- ohne Bildoptimierung
                <img
                  src={post.coverPath}
                  alt=""
                  loading="lazy"
                  className="aspect-[16/9] w-full rounded-card object-cover"
                />
              ) : null}
              {post.publishedAt ? (
                <p className="text-sm text-muted">{DATE.format(post.publishedAt)}</p>
              ) : null}
              <h2 className="font-display text-xl font-semibold group-hover:text-brand">
                {post.title}
              </h2>
              {post.excerpt ? <p className="text-muted">{post.excerpt}</p> : null}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
