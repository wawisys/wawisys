import type { CampaignStatus } from "@wawisys/db";
import type { BadgeTone } from "@wawisys/ui";

export const CAMPAIGN_TONE: Record<CampaignStatus, BadgeTone> = {
  draft: "neutral",
  sending: "info",
  sent: "brand",
  cancelled: "warning",
};
