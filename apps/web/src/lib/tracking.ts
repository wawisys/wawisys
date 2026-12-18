import { parseConsentConfig, type ConsentConfig } from "@wawisys/consent";
import { trackingActive, type Tracking } from "./tracking-env";

export { trackingActive, trackingCsp, trackingSettings, type Tracking } from "./tracking-env";

/*
 * Tracking auf wawisys.com (Len, 27.10.2026: vorbereitet; 18.12.2026: Matomo an). Aktiv, wenn zur
 * Laufzeit MATOMO_URL + MATOMO_SITE_ID bzw. GOOGLE_ADS_ID gesetzt sind (Umgebung des Containers) –
 * die öffentlichen Images bleiben ohne Kennungen. Dann gibt es Cookie-Banner (@wawisys/consent), Dienste laden
 * erst nach Einwilligung, und Datenschutzerklärung und CSP nennen genau diese Dienste.
 * Nie in den Shops der Händler; im Admin nur auf Login und Registrieren (K4, ENTSCHEIDUNGEN 70).
 */

/** Banner-Konfiguration für wawisys.com – null, wenn nichts eingeschaltet ist */
export function trackingConsent(t: Tracking): ConsentConfig | null {
  if (!trackingActive(t)) return null;
  const defaults = parseConsentConfig({});
  const necessary = defaults.categories.find((c) => c.key === "necessary")!;
  return parseConsentConfig({
    general: { cookieName: "wws_site_consent", logEnabled: false },
    design: { btnUppercase: false, headingUppercase: false, btnRadius: 10, modalRadius: 16 },
    texts: {
      bannerText:
        "Wir möchten messen, wie wawisys.com genutzt wird, und sehen, ob Registrierungen aus unseren Anzeigen kommen. Das geht nur mit deiner Einwilligung. Du kannst alles ablehnen – die Seite funktioniert genauso. Mehr in der",
      policyLabel: "Datenschutzerklärung",
      policyUrl: "/datenschutz",
      introLinkUrl: "/datenschutz",
    },
    integrations: {
      gcmEnabled: Boolean(t.adsId),
      gtagIds: t.adsId ? [t.adsId] : [],
      gtagMode: "basic",
      // Die Prüfung verlangt bestehende Kategorien: ohne Google Ads gibt es „marketing“ nicht, dann
      // zeigen die ungenutzten Dienste auf „statistics“ (sonst fiele alles auf die Vorgaben zurück)
      gtagCategory: t.adsId ? "marketing" : "statistics",
      metaCategory: t.adsId ? "marketing" : "statistics",
    },
    categories: [
      {
        ...necessary,
        description:
          "Speichert deine Auswahl in diesem Banner. Ohne dieses Cookie müssten wir bei jedem Besuch erneut fragen.",
        services: [
          {
            name: "Cookie-Einwilligung",
            provider: "Studio Luy UG (wawisys)",
            purpose: "Speichert deine Auswahl",
            cookies: "wws_site_consent",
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
                "Matomo zählt Besuche und zeigt uns, welche Seiten gelesen werden. Die Daten bleiben auf unserem Server, IP-Adressen werden gekürzt.",
              gcm: ["analytics_storage"],
              services: [
                {
                  name: "Matomo",
                  provider: "Studio Luy UG (selbst betrieben)",
                  purpose: "Reichweitenmessung",
                  cookies: "_pk_id*, _pk_ses*",
                  duration: "_pk_id 13 Monate, _pk_ses 30 Minuten",
                },
              ],
            },
          ]
        : []),
      ...(t.adsId
        ? [
            {
              key: "marketing",
              title: "Werbung",
              description:
                "Google Ads misst, ob eine Registrierung aus einer unserer Anzeigen kommt, und zeigt Besuchern unserer Seite später wieder Anzeigen von wawisys.",
              gcm: ["ad_storage", "ad_user_data", "ad_personalization"],
              services: [
                {
                  name: "Google Ads",
                  provider: "Google Ireland Ltd., Dublin",
                  purpose: "Conversion-Messung und Remarketing",
                  cookies: "_gcl_*, IDE, test_cookie",
                  duration: "bis zu 13 Monate",
                  privacyUrl: "https://policies.google.com/privacy",
                },
              ],
            },
          ]
        : []),
    ],
  });
}

/** Matomo-Snippet – nur mit geprüfter URL und Site-ID aus trackingSettings */
export function matomoSnippet(m: NonNullable<Tracking["matomo"]>): string {
  const url = JSON.stringify(m.url);
  return `var _paq=window._paq=window._paq||[];_paq.push(['trackPageView']);_paq.push(['enableLinkTracking']);(function(){var u=${url};_paq.push(['setTrackerUrl',u+'matomo.php']);_paq.push(['setSiteId',${JSON.stringify(m.siteId)}]);${m.cookieDomain ? `_paq.push(['setCookieDomain',${JSON.stringify(m.cookieDomain)}]);` : ""}var d=document,g=d.createElement('script'),s=d.getElementsByTagName('script')[0];g.async=true;g.src=u+'matomo.js';s.parentNode.insertBefore(g,s);})();`;
}
