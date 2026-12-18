import { parseConsentConfig, type ConsentConfig } from "@wawisys/consent";
import { trackingActive, type Tracking } from "./tracking-env";

export { trackingActive, trackingCsp, trackingSettings, type Tracking } from "./tracking-env";

/* Banner für Login und Registrieren auf app.wawisys.com (K4) – null, wenn nichts eingeschaltet ist */
export function trackingConsent(t: Tracking): ConsentConfig | null {
  if (!trackingActive(t)) return null;
  const defaults = parseConsentConfig({});
  const necessary = defaults.categories.find((c) => c.key === "necessary")!;
  return parseConsentConfig({
    general: { cookieName: "wws_app_consent", logEnabled: false },
    design: { btnUppercase: false, headingUppercase: false, btnRadius: 10, modalRadius: 16 },
    texts: {
      bannerText:
        "Wir möchten sehen, ob Registrierungen aus unseren Anzeigen kommen und wie diese Seiten genutzt werden. Das geht nur mit deiner Einwilligung – im eingeloggten Bereich messen wir nichts. Du kannst alles ablehnen, die Anmeldung funktioniert genauso. Mehr in der",
      policyLabel: "Datenschutzerklärung",
      policyUrl: "https://wawisys.com/datenschutz",
      introLinkUrl: "https://wawisys.com/datenschutz",
    },
    integrations: {
      gcmEnabled: Boolean(t.adsId),
      gtagIds: t.adsId ? [t.adsId] : [],
      gtagMode: "basic",
      // Die Prüfung verlangt bestehende Kategorien: ohne Google Ads gibt es „marketing“ nicht, dann
      // zeigen die ungenutzten Dienste auf „statistics“ (sonst fiele alles auf die Vorgaben zurück)
      gtagCategory: t.adsId ? "marketing" : "statistics",
      metaCategory: t.adsId ? "marketing" : "statistics",
      matomoUrl: t.matomo?.url ?? "",
      matomoSiteId: t.matomo?.siteId ?? "",
      matomoCookieDomain: t.matomo?.cookieDomain ?? "",
      matomoCategory: "statistics",
    },
    categories: [
      {
        ...necessary,
        description:
          "Speichert deine Auswahl in diesem Banner und hält dich nach dem Login angemeldet.",
        services: [
          {
            name: "Cookie-Einwilligung",
            provider: "Studio Luy UG (wawisys)",
            purpose: "Speichert deine Auswahl",
            cookies: "wws_app_consent",
            duration: "12 Monate",
          },
        ],
      },
      ...(t.matomo
        ? [
            {
              key: "statistics",
              title: "Statistik",
              description:
                "Matomo zählt Besuche auf Login und Registrierung. Die Daten bleiben auf unserem Server, IP-Adressen werden gekürzt.",
              gcm: ["analytics_storage"],
            },
          ]
        : []),
      ...(t.adsId
        ? [
            {
              key: "marketing",
              title: "Werbung",
              description:
                "Google Ads misst, ob eine Registrierung aus einer unserer Anzeigen kommt.",
              gcm: ["ad_storage", "ad_user_data", "ad_personalization"],
            },
          ]
        : []),
    ],
  });
}
