import type { Metadata } from "next";
import Link from "next/link";
import { PostCard } from "@/components/blog/post-card";
import { Footer } from "@/components/landing/closing";
import { Header } from "@/components/landing/header";
import { POSTS } from "@/lib/blog";
import { BLOG_DESCRIPTION, blogJsonLd, jsonLdScript } from "@/lib/blog/structured-data";

export const metadata: Metadata = {
  title: "Blog: Neuigkeiten und Anleitungen für Händler",
  description: BLOG_DESCRIPTION,
  alternates: {
    canonical: "/blog",
    types: { "application/rss+xml": [{ url: "/blog/feed.xml", title: "wawisys-Blog" }] },
  },
  openGraph: {
    type: "website",
    url: "/blog",
    title: "wawisys-Blog",
    description: BLOG_DESCRIPTION,
  },
};

export default function BlogPage() {
  return (
    <>
      <Header />
      <main className="mx-auto max-w-6xl px-4 py-12">
        <nav aria-label="Brotkrumen" className="mb-6 text-sm text-muted">
          <Link href="/" className="hover:text-text">
            Startseite
          </Link>{" "}
          › <span aria-current="page">Blog</span>
        </nav>
        <h1 className="mb-3 text-[clamp(2rem,4vw,2.75rem)] font-semibold tracking-tight">
          Blog: Neuigkeiten und Anleitungen für Händler
        </h1>
        <p className="mb-3 max-w-2xl text-lg text-muted">{BLOG_DESCRIPTION}</p>
        <p className="mb-10 text-sm text-muted">
          <a
            href="/blog/feed.xml"
            className="inline-flex min-h-11 items-center underline hover:text-text"
          >
            Per RSS abonnieren
          </a>
        </p>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {POSTS.map((post) => (
            <PostCard key={post.slug} post={post} />
          ))}
        </div>
      </main>
      <Footer />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: jsonLdScript(blogJsonLd()) }}
      />
    </>
  );
}
