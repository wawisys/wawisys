import type { MetadataRoute } from "next";

/** PWA: Händler legen die Verwaltung auf den Homescreen (Konzept: „Mobile Admin“). */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "wawisys",
    short_name: "wawisys",
    start_url: "/",
    display: "standalone",
    background_color: "white",
    theme_color: "white",
    icons: [{ src: "/icon.svg", sizes: "any", type: "image/svg+xml" }],
  };
}
