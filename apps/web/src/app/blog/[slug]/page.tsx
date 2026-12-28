import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { buttonClass } from "@wawisys/ui";
import { YouTubeVideo } from "@wawisys/ui/video";
import { Markdown } from "@/components/blog/markdown";
import { PostCard } from "@/components/blog/post-card";
import { Footer } from "@/components/landing/closing";
import { Header } from "@/components/landing/header";
import { POSTS, formatDate, getPost, relatedPosts, seoTitle } from "@/lib/blog";
import { parseMarkdown, readingMinutes } from "@/lib/blog/markdown";
import { jsonLdScript, postJsonLd } from "@/lib/blog/structured-data";
import { LINKS } from "@/lib/site";

type Props = { params: Promise<{ slug: string }> };

export function generateStaticParams() {
  return POSTS.map((post) => ({ slug: post.slug }));
}

export const dynamicParams = false;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const post = getPost((await params).slug);
  if (!post) return {};
  const path = `/blog/${post.slug}`;
  return {
    // Ohne „· wawisys“: der Titel ist auf höchstens 60 Zeichen geschrieben
    title: { absolute: seoTitle(post) },
    description: post.description,
    keywords: post.keywords,
    alternates: {
      canonical: path,
      types: { "application/rss+xml": [{ url: "/blog/feed.xml", title: "wawisys-Blog" }] },
    },
    openGraph: {
      type: "article",
      url: path,
      title: seoTitle(post),
      description: post.description,
      publishedTime: post.date,
      modifiedTime: post.updated ?? post.date,
      section: post.kind,
      tags: post.keywords,
    },
    twitter: { card: "summary_large_image", title: seoTitle(post), description: post.description },
  };
}

export default async function BlogPostPage({ params }: Props) {
  const post = getPost((await params).slug);
  if (!post) notFound();
  const blocks = parseMarkdown(post.body);
  const related = relatedPosts(post);
  return (
    <>
      <Header />
      <main className="mx-auto max-w-3xl px-4 py-12">
        <nav aria-label="Brotkrumen" className="mb-6 text-sm text-muted">
          <Link href="/" className="hover:text-text">
            Startseite
          </Link>{" "}
          ›{" "}
          <Link href="/blog" className="hover:text-text">
            Blog
          </Link>{" "}
          › <span aria-current="page">{post.title}</span>
        </nav>
        <article>
          <header className="mb-8">
            <p className="mb-3 text-sm text-muted">
              <span className="font-medium text-brand">{post.kind}</span> ·{" "}
              <time dateTime={post.date}>{formatDate(post.date)}</time>
              {post.updated && post.updated !== post.date ? (
                <>
                  {" "}
                  · aktualisiert am <time dateTime={post.updated}>{formatDate(post.updated)}</time>
                </>
              ) : null}{" "}
              · {readingMinutes(blocks)} Min. Lesezeit · von wawisys
            </p>
            <h1 className="text-[clamp(2rem,4vw,2.75rem)] leading-tight font-semibold tracking-tight">
              {post.title}
            </h1>
          </header>

          <section
            aria-labelledby="kurz-gesagt"
            className="mb-10 rounded-xl border border-border bg-surface-2 p-5"
          >
            <h2 id="kurz-gesagt" className="mb-2 font-semibold">
              Kurz gesagt
            </h2>
            <p className="leading-relaxed">{post.answer}</p>
          </section>

          {post.video ? (
            <YouTubeVideo video={post.video} privacyHref="/datenschutz#youtube" className="mb-10" />
          ) : null}

          <Markdown blocks={blocks} />

          <section aria-labelledby="fragen" className="mt-12">
            <h2 id="fragen" className="mb-4 text-2xl font-semibold tracking-tight">
              Häufige Fragen
            </h2>
            <div className="flex flex-col gap-5">
              {post.faq.map((item) => (
                <div key={item.q}>
                  <h3 className="mb-1 font-semibold">{item.q}</h3>
                  <p className="text-muted">{item.a}</p>
                </div>
              ))}
            </div>
          </section>
        </article>

        <aside className="mt-12 flex flex-wrap items-center justify-between gap-4 rounded-xl bg-brand p-6 text-brand-contrast">
          <p className="font-medium">Warenwirtschaft und Shop in einer App – probier es aus.</p>
          <a
            href={LINKS.signup}
            className="inline-flex min-h-11 items-center rounded-control bg-brand-contrast px-5 font-medium text-brand"
          >
            Jetzt starten
          </a>
        </aside>

        {related.length ? (
          <section aria-labelledby="weiterlesen" className="mt-12">
            <h2 id="weiterlesen" className="mb-4 text-2xl font-semibold tracking-tight">
              Weiterlesen
            </h2>
            <div className="grid gap-4 sm:grid-cols-2">
              {related.map((item) => (
                <PostCard key={item.slug} post={item} heading="h3" />
              ))}
            </div>
          </section>
        ) : null}

        <p className="mt-10">
          <Link href="/blog" className={buttonClass("secondary")}>
            Alle Beiträge
          </Link>
        </p>
      </main>
      <Footer />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: jsonLdScript(postJsonLd(post)) }}
      />
    </>
  );
}
