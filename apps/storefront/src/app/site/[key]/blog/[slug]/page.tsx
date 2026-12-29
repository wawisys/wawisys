import type { Metadata } from "next";
import { cache } from "react";
import Link from "next/link";
import { getPublishedContent, withTenant } from "@wawisys/db";
import { ContentBody } from "@/components/content-body";
import { JsonLd } from "@/components/json-ld";
import { db } from "@/lib/db";
import { alternates, getFront, shopBase, shopOrigin } from "@/lib/front";
import { redirectOrNotFound } from "@/lib/redirects";
import { seoMetadata } from "@/lib/seo";
import { SeoFaq } from "@/components/seo-faq";

/* Blogbeitrag (U3) unter /blog/<slug> */

type Props = { params: Promise<{ key: string; slug: string }> };

const load = cache(async (key: string, slug: string) => {
  const front = await getFront(key);
  if (!front) return null;
  const post = await withTenant(db, front.shop.tenantId, (tx) =>
    getPublishedContent(tx, "post", decodeURIComponent(slug), front.drafts),
  );
  return post ? { front, post } : null;
});

const DATE = new Intl.DateTimeFormat("de-DE", { dateStyle: "long", timeZone: "Europe/Berlin" });

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { key, slug } = await params;
  const data = await load(key, slug);
  if (!data) return {};
  return {
    ...seoMetadata(data.post, { title: data.post.title, description: data.post.excerpt }),
    alternates: await alternates(`/blog/${data.post.slug}`),
  };
}

export default async function BlogPostPage({ params }: Props) {
  const { key, slug } = await params;
  const data = await load(key, slug);
  if (!data) return redirectOrNotFound(key, `/blog/${decodeURIComponent(slug)}`);
  const { post, front } = data;
  const base = await shopBase();
  const origin = await shopOrigin();
  return (
    <article className="mx-auto max-w-3xl space-y-6 px-4 py-10">
      <p className="text-sm text-muted">
        <Link href={`${base}/blog`} className="hover:text-brand">
          Blog
        </Link>
        {post.publishedAt ? ` · ${DATE.format(post.publishedAt)}` : ""}
      </p>
      <h1 className="font-display text-3xl font-semibold tracking-tight">{post.title}</h1>
      <ContentBody source={post.body} base={base} />
      <SeoFaq faq={post.seoFaq} className="pt-4" />
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@type": "BlogPosting",
          headline: post.title,
          description: post.excerpt,
          datePublished: post.publishedAt?.toISOString(),
          dateModified: post.updatedAt.toISOString(),
          ...(post.coverPath ? { image: `${origin}${post.coverPath}` } : {}),
          publisher: { "@type": "Organization", name: front.shop.name },
          mainEntityOfPage: `${origin}/blog/${post.slug}`,
        }}
      />
    </article>
  );
}
