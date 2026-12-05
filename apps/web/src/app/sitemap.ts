import type { MetadataRoute } from "next";
import { APPS } from "@wawisys/apps";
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
  return paths.map((path) => ({
    url: `${SITE_URL}${path === "/" ? "" : path}`,
    changeFrequency: path.startsWith("/apps") || path === "/" ? "weekly" : "yearly",
    priority: path === "/" ? 1 : path.startsWith("/apps") ? 0.6 : 0.3,
  }));
}
