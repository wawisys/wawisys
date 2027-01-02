import type { Metadata } from "next";
import { Card } from "@wawisys/ui";
import { YouTubeVideo } from "@wawisys/ui/video";
import {
  VIDEO_ORDER_PROCESSING,
  VIDEO_PRODUCT_CREATE,
  VIDEO_SELF_HOSTING,
  VIDEO_SEO,
  VIDEO_SHOP_DESIGN,
  VIDEO_SHOP_OPENING,
  type WawisysVideo,
} from "@wawisys/ui/videos";
import { PageHeader } from "@/components/page-header";
import { helpSections } from "@/lib/help";
import { requireTenant } from "@/lib/session";
import { HelpBrowser } from "./help-browser";

export const metadata: Metadata = { title: "Hilfe" };

/** Videoanleitungen oben in der Hilfe – laden erst nach einem Klick */
const VIDEOS: { heading: string; video: WawisysVideo }[] = [
  { heading: "Video: Online-Shop eröffnen in gut einer Minute", video: VIDEO_SHOP_OPENING },
  { heading: "Video: Artikel mit Varianten, Bildern und Bestand", video: VIDEO_PRODUCT_CREATE },
  { heading: "Video: Shop-Design mit Farben, Schrift und Banner", video: VIDEO_SHOP_DESIGN },
  { heading: "Video: Bestellung mit Zahlung, Versand und Rechnung", video: VIDEO_ORDER_PROCESSING },
  { heading: "Video: SEO mit Titel, Beschreibung und Search Console", video: VIDEO_SEO },
  { heading: "Video: wawisys selbst hosten mit Docker", video: VIDEO_SELF_HOSTING },
];

/* Hilfe (Phase N, N3): alle Funktionen gegliedert, mit Suche – für jede Rolle */
export default async function HelpPage() {
  await requireTenant();
  return (
    <>
      <PageHeader title="Hilfe" />
      <div className="mb-6 grid gap-4 lg:grid-cols-2 2xl:grid-cols-3">
        {VIDEOS.map(({ heading, video }) => (
          <Card key={video.id} className="space-y-3" data-hilfe-video="">
            <h2 className="font-medium">{heading}</h2>
            <YouTubeVideo video={video} privacyHref="https://wawisys.com/datenschutz#youtube" />
          </Card>
        ))}
      </div>
      <HelpBrowser sections={helpSections()} />
    </>
  );
}
