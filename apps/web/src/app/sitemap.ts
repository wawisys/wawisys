import type { MetadataRoute } from "next";
import { APPS } from "@wawisys/apps";
import { POSTS, postUrl } from "@/lib/blog";
import { SITE_URL } from "@/lib/site";

export default function sitemap(): MetadataRoute.Sitemap {
  const paths = [
    "/",
    "/apps",
    ...APPS.map((app) => `/apps/${app.slug}`),
    "/impressum",
    "/datenschutz",
    "/agb",
    "/avv",
    "/unterauftragsverarbeiter",
  ];
  const pages: MetadataRoute.Sitemap = paths.map((path) => ({
    url: `${SITE_URL}${path === "/" ? "" : path}`,
    changeFrequency: path.startsWith("/apps") || path === "/" ? "weekly" : "yearly",
    priority: path === "/" ? 1 : path.startsWith("/apps") ? 0.6 : 0.3,
  }));
  const latest = POSTS[0];
  const blog: MetadataRoute.Sitemap = [
    {
      url: `${SITE_URL}/blog`,
      lastModified: latest ? (latest.updated ?? latest.date) : undefined,
      changeFrequency: "weekly",
      priority: 0.7,
    },
    ...POSTS.map((post) => ({
      url: postUrl(post),
      lastModified: post.updated ?? post.date,
      changeFrequency: "monthly" as const,
      priority: 0.6,
    })),
  ];
  return [...pages, ...blog];
}
