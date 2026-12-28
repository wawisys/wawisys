import type { Metadata } from "next";
import { Card } from "@wawisys/ui";
import { YouTubeVideo } from "@wawisys/ui/video";
import { VIDEO_SHOP_OPENING } from "@wawisys/ui/videos";
import { PageHeader } from "@/components/page-header";
import { helpSections } from "@/lib/help";
import { requireTenant } from "@/lib/session";
import { HelpBrowser } from "./help-browser";

export const metadata: Metadata = { title: "Hilfe" };

/* Hilfe (Phase N, N3): alle Funktionen gegliedert, mit Suche – für jede Rolle */
export default async function HelpPage() {
  await requireTenant();
  return (
    <>
      <PageHeader title="Hilfe" />
      <Card className="mb-6 max-w-2xl space-y-3" data-hilfe-video="">
        <h2 className="font-medium">Video: Online-Shop eröffnen in gut einer Minute</h2>
        <YouTubeVideo
          video={VIDEO_SHOP_OPENING}
          privacyHref="https://wawisys.com/datenschutz#youtube"
        />
      </Card>
      <HelpBrowser sections={helpSections()} />
    </>
  );
}
