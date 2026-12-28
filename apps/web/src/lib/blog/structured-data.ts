import { videoUrl, type WawisysVideo } from "@wawisys/ui/videos";
import { SITE_URL } from "@/lib/urls";
import { POSTS, postUrl, seoTitle, type BlogPost } from "./index";
import { parseMarkdown, plainText } from "./markdown";

/*
 * Strukturierte Daten (schema.org, JSON-LD) für den Blog: BlogPosting, FAQPage und BreadcrumbList je
 * Beitrag, Blog mit Liste für die Übersicht. Suchmaschinen und KI-Suchen lesen daraus Titel, Datum,
 * Herausgeber und die Fragen mit Antworten.
 */

const PUBLISHER = {
  "@type": "Organization",
  "@id": `${SITE_URL}/#organization`,
  name: "wawisys",
  url: SITE_URL,
  logo: { "@type": "ImageObject", url: `${SITE_URL}/icon.svg` },
};

const BLOG_URL = `${SITE_URL}/blog`;

export function postJsonLd(post: BlogPost): object[] {
  const url = postUrl(post);
  const words = plainText(parseMarkdown(post.body)).split(/\s+/).filter(Boolean).length;
  return [
    {
      "@context": "https://schema.org",
      "@type": "BlogPosting",
      "@id": `${url}#artikel`,
      headline: seoTitle(post),
      name: post.title,
      description: post.description,
      abstract: post.answer,
      datePublished: post.date,
      dateModified: post.updated ?? post.date,
      inLanguage: "de-DE",
      url,
      mainEntityOfPage: { "@type": "WebPage", "@id": url },
      image: `${url}/opengraph-image`,
      keywords: post.keywords.join(", "),
      articleSection: post.kind,
      wordCount: words,
      author: PUBLISHER,
      publisher: PUBLISHER,
      isPartOf: { "@type": "Blog", "@id": `${BLOG_URL}#blog`, name: "wawisys-Blog" },
    },
    {
      "@context": "https://schema.org",
      "@type": "FAQPage",
      "@id": `${url}#fragen`,
      mainEntity: post.faq.map((item) => ({
        "@type": "Question",
        name: item.q,
        acceptedAnswer: { "@type": "Answer", text: item.a },
      })),
    },
    ...(post.video ? [videoJsonLd(post.video, url)] : []),
    breadcrumbs([
      { name: "Startseite", url: SITE_URL },
      { name: "Blog", url: BLOG_URL },
      { name: post.title, url },
    ]),
  ];
}

/** VideoObject: Video auf YouTube, eingebettet im Beitrag */
function videoJsonLd(video: WawisysVideo, pageUrl: string): object {
  return {
    "@context": "https://schema.org",
    "@type": "VideoObject",
    "@id": `${pageUrl}#video`,
    name: video.title,
    description: video.description,
    uploadDate: video.uploadDate,
    duration: video.duration,
    thumbnailUrl: `${SITE_URL}/videos/${video.id}.jpg`,
    contentUrl: videoUrl(video),
    embedUrl: `https://www.youtube-nocookie.com/embed/${video.id}`,
    inLanguage: "de-DE",
    publisher: PUBLISHER,
  };
}

export function blogJsonLd(): object[] {
  return [
    {
      "@context": "https://schema.org",
      "@type": "Blog",
      "@id": `${BLOG_URL}#blog`,
      name: "wawisys-Blog",
      description: BLOG_DESCRIPTION,
      url: BLOG_URL,
      inLanguage: "de-DE",
      publisher: PUBLISHER,
      blogPost: POSTS.map((post) => ({
        "@type": "BlogPosting",
        "@id": `${postUrl(post)}#artikel`,
        headline: seoTitle(post),
        url: postUrl(post),
        datePublished: post.date,
        dateModified: post.updated ?? post.date,
      })),
    },
    breadcrumbs([
      { name: "Startseite", url: SITE_URL },
      { name: "Blog", url: BLOG_URL },
    ]),
  ];
}

export const BLOG_DESCRIPTION =
  "Neuigkeiten und Anleitungen zu wawisys: Warenwirtschaft, Online-Shop, Lager, Versand, Zahlung, Abos und Buchhaltung – Schritt für Schritt für kleine Händler.";

function breadcrumbs(items: { name: string; url: string }[]): object {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map((item, index) => ({
      "@type": "ListItem",
      position: index + 1,
      name: item.name,
      item: item.url,
    })),
  };
}

/** Für ein <script type="application/ld+json"> – „<“ maskiert, damit nichts aus dem Skript ausbricht */
export function jsonLdScript(data: object | object[]): string {
  return JSON.stringify(data).replace(/</g, "\\u003c");
}
