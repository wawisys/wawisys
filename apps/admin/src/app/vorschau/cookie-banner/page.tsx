import type { Metadata } from "next";
import { requirePermission } from "@/lib/session";
import { BannerPreview } from "./banner-preview";

export const metadata: Metadata = { title: "Vorschau Cookie-Banner" };

/**
 * Live-Vorschau des Cookie-Banners (K2) – nur als iframe in Einstellungen → Cookie-Banner. Eigene
 * Seite, damit der Banner seine eigene Fensterbreite hat (Handy/Desktop) und die Admin-Seite
 * nicht sperrt. Die Einstellungen kommen per postMessage vom Formular, ungespeichert.
 */
export default async function CookieBannerPreviewPage() {
  await requirePermission("settings:write");
  return <BannerPreview />;
}
