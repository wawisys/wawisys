import type { ConsentConfig, ConsentService } from "./schema";

/*
 * Feste Dienste (Sprint K1). Händler tragen nur Kennungen ein – kein eigener Code
 * (ENTSCHEIDUNGEN 37). Jeder Dienst bringt mit: Lade-Code, die Hosts für die CSP des Shops,
 * seine Cookies (für Widerruf und Präferenz-Center) und die Angaben für die
 * Datenschutzerklärung. Geladen wird nur, was eine Kennung hat, und erst nach Einwilligung in
 * die gewählte Kategorie.
 */

export interface ServiceHosts {
  script: string[];
  connect: string[];
  img: string[];
  frame: string[];
}

export interface ConsentTag {
  id: string;
  /** null = lädt immer (nur Google im Modus „advanced“) */
  category: string | null;
  src?: string;
  inline?: string;
}

export interface ActiveService {
  id: string;
  category: string | null;
  /** Für Präferenz-Center und Datenschutzerklärung */
  info: ConsentService;
  hosts: ServiceHosts;
  tags: ConsentTag[];
}

const json = (v: unknown) => JSON.stringify(v).replace(/</g, "\\u003c");
const hosts = (h: Partial<ServiceHosts>): ServiceHosts => ({
  script: h.script ?? [],
  connect: h.connect ?? [],
  img: h.img ?? [],
  frame: h.frame ?? [],
});

/** Matomo: Cloud (…matomo.cloud, Skript vom CDN) oder selbst betrieben */
export function matomoEndpoints(
  url: string,
): { base: string; script: string; origins: string[] } | null {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  if (parsed.protocol !== "https:" || parsed.username || parsed.password) return null;
  const base = `${parsed.origin}${parsed.pathname.replace(/\/?$/, "/")}`;
  const cloud = /\.matomo\.cloud$/.test(parsed.hostname);
  return {
    base,
    script: cloud ? `https://cdn.matomo.cloud/${parsed.hostname}/matomo.js` : `${base}matomo.js`,
    origins: cloud ? [parsed.origin, "https://cdn.matomo.cloud"] : [parsed.origin],
  };
}

/** Google-Tag-IDs zum Laden: eingetragene IDs plus die AW-ID der Ads-Conversion */
export function googleTagIds(cfg: ConsentConfig): string[] {
  const i = cfg.integrations;
  const conversionId = i.gtagAdsConversion.split("/")[0];
  return conversionId && !i.gtagIds.includes(conversionId)
    ? [...i.gtagIds, conversionId]
    : i.gtagIds;
}

/**
 * Ads-Conversion beim Kauf für den Shop: send_to und die Kategorie, in die eingewilligt sein muss
 * (die mit dem Signal ad_storage, sonst „marketing“). null = keine Conversion eingetragen.
 */
export function googleAdsConversion(
  cfg: ConsentConfig,
): { sendTo: string; category: string } | null {
  const sendTo = cfg.integrations.gtagAdsConversion;
  if (!sendTo) return null;
  const ads = cfg.categories.find((c) => !c.required && c.gcm.includes("ad_storage"));
  return { sendTo, category: ads?.key ?? "marketing" };
}

/** Alle Dienste, die in dieser Konfiguration eine Kennung haben */
export function activeServices(cfg: ConsentConfig): ActiveService[] {
  const i = cfg.integrations;
  const out: ActiveService[] = [];

  const gtagIds = googleTagIds(cfg);
  if (gtagIds.length > 0) {
    const category = i.gtagMode === "basic" ? i.gtagCategory : null;
    const first = gtagIds[0]!;
    const analytics = gtagIds.some((id) => id.startsWith("G-"));
    const ads = gtagIds.some((id) => id.startsWith("AW-") || id.startsWith("DC-"));
    out.push({
      id: "google",
      category,
      info: {
        name:
          [analytics ? "Google Analytics" : null, ads ? "Google Ads" : null]
            .filter(Boolean)
            .join(" und ") || "Google-Tag",
        provider: "Google Ireland Limited, Gordon House, Barrow Street, Dublin 4, Irland",
        country: "USA (EU-US Data Privacy Framework)",
        purpose: [
          analytics ? "Reichweitenmessung und Analyse des Nutzungsverhaltens" : null,
          ads ? "Messung von Werbeerfolgen (Conversions) und Remarketing" : null,
        ]
          .filter(Boolean)
          .join("; "),
        cookies: [analytics ? "_ga, _ga_*" : null, ads ? "_gcl_*" : null]
          .filter(Boolean)
          .join(", "),
        duration: "bis zu 2 Jahre",
        privacyUrl: "https://policies.google.com/privacy",
      },
      hosts: hosts({
        script: ["https://www.googletagmanager.com"],
        connect: [
          "https://www.googletagmanager.com",
          "https://*.google-analytics.com",
          "https://*.analytics.google.com",
          "https://*.g.doubleclick.net",
          "https://www.google.com",
          // Ads-Conversions gehen an googleadservices.com
          ...(ads ? ["https://www.googleadservices.com"] : []),
        ],
        img: [
          "https://www.googletagmanager.com",
          "https://*.google-analytics.com",
          "https://*.g.doubleclick.net",
          "https://www.google.com",
          ...(ads ? ["https://www.googleadservices.com"] : []),
        ],
        frame: ["https://td.doubleclick.net", "https://www.googletagmanager.com"],
      }),
      tags: [
        {
          id: "wws-gtag-src",
          category,
          src: `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(first)}`,
        },
        {
          id: "wws-gtag",
          category,
          inline:
            "gtag('js',new Date());" + gtagIds.map((id) => `gtag('config',${json(id)});`).join(""),
        },
      ],
    });
  }

  if (i.gtmId) {
    out.push({
      id: "gtm",
      category: i.gtmCategory,
      info: {
        name: "Google Tag Manager",
        provider: "Google Ireland Limited, Gordon House, Barrow Street, Dublin 4, Irland",
        country: "USA (EU-US Data Privacy Framework)",
        purpose:
          "Verwaltung und Auslieferung von Analyse- und Werbe-Tags; welche Dienste der Container lädt, legt der Shopbetreiber fest",
        cookies: "je nach Tags im Container, z. B. _ga, _gcl_*",
        duration: "bis zu 2 Jahre",
        privacyUrl: "https://policies.google.com/privacy",
      },
      // Tags im Container können weitere Hosts brauchen – erlaubt sind die von Google
      hosts: hosts({
        script: ["https://www.googletagmanager.com", "https://*.googletagmanager.com"],
        connect: [
          "https://www.googletagmanager.com",
          "https://*.google-analytics.com",
          "https://*.analytics.google.com",
          "https://*.g.doubleclick.net",
          "https://www.google.com",
          "https://www.googleadservices.com",
        ],
        img: [
          "https://www.googletagmanager.com",
          "https://*.google-analytics.com",
          "https://*.g.doubleclick.net",
          "https://www.google.com",
          "https://www.googleadservices.com",
        ],
        frame: ["https://www.googletagmanager.com", "https://td.doubleclick.net"],
      }),
      tags: [
        {
          id: "wws-gtm",
          category: i.gtmCategory,
          inline:
            "(function(w,d,s,l,i){w[l]=w[l]||[];w[l].push({'gtm.start':new Date().getTime(),event:'gtm.js'});var f=d.getElementsByTagName(s)[0],j=d.createElement(s);j.async=true;j.src='https://www.googletagmanager.com/gtm.js?id='+encodeURIComponent(i);f.parentNode.insertBefore(j,f);})" +
            `(window,document,'script','dataLayer',${json(i.gtmId)});`,
        },
      ],
    });
  }

  if (i.metaPixelId) {
    out.push({
      id: "meta",
      category: i.metaCategory,
      info: {
        name: "Meta Pixel",
        provider: "Meta Platforms Ireland Limited, Merrion Road, Dublin 4, Irland",
        country: "USA (EU-US Data Privacy Framework)",
        purpose: "Messung von Werbeerfolgen und Zielgruppen für Werbung auf Facebook und Instagram",
        cookies: "_fbp, fr",
        duration: "bis zu 3 Monate",
        privacyUrl: "https://www.facebook.com/privacy/policy/",
      },
      hosts: hosts({
        script: ["https://connect.facebook.net"],
        connect: ["https://www.facebook.com", "https://connect.facebook.net"],
        img: ["https://www.facebook.com"],
      }),
      tags: [
        {
          id: "wws-meta-pixel",
          category: i.metaCategory,
          inline:
            "!function(f,b,e,v,n,t,s){if(f.fbq)return;n=f.fbq=function(){n.callMethod?n.callMethod.apply(n,arguments):n.queue.push(arguments)};if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';n.queue=[];t=b.createElement(e);t.async=!0;t.src=v;s=b.getElementsByTagName(e)[0];s.parentNode.insertBefore(t,s)}(window,document,'script','https://connect.facebook.net/en_US/fbevents.js');" +
            `fbq('consent','grant');fbq('init',${json(i.metaPixelId)});fbq('track','PageView');`,
        },
      ],
    });
  }

  const matomo = i.matomoUrl && i.matomoSiteId ? matomoEndpoints(i.matomoUrl) : null;
  if (matomo) {
    const cloud = matomo.origins.length > 1;
    out.push({
      id: "matomo",
      category: i.matomoCategory,
      info: {
        name: "Matomo",
        provider: cloud
          ? "InnoCraft Ltd., 7 Waterloo Quay PO625, 6140 Wellington, Neuseeland"
          : "Shopbetreiber (selbst betrieben)",
        country: cloud ? "Neuseeland (Angemessenheitsbeschluss der EU)" : "",
        purpose: "Reichweitenmessung und Analyse des Nutzungsverhaltens",
        cookies: "_pk_id*, _pk_ses*",
        duration: "_pk_id 13 Monate, _pk_ses 30 Minuten",
        privacyUrl: cloud ? "https://matomo.org/privacy-policy/" : "",
      },
      hosts: hosts({ script: matomo.origins, connect: matomo.origins, img: matomo.origins }),
      tags: [
        {
          id: "wws-matomo",
          category: i.matomoCategory,
          inline:
            "var _paq=window._paq=window._paq||[];_paq.push(['trackPageView']);_paq.push(['enableLinkTracking']);" +
            `(function(){var u=${json(matomo.base)};_paq.push(['setTrackerUrl',u+'matomo.php']);_paq.push(['setSiteId',${json(i.matomoSiteId)}]);` +
            (i.matomoCookieDomain
              ? `_paq.push(['setCookieDomain',${json(i.matomoCookieDomain)}]);`
              : "") +
            `var d=document,g=d.createElement('script'),s=d.getElementsByTagName('script')[0];g.async=true;g.src=${json(matomo.script)};s.parentNode.insertBefore(g,s);})();`,
        },
      ],
    });
  }

  if (i.tiktokPixelId) {
    out.push({
      id: "tiktok",
      category: i.tiktokCategory,
      info: {
        name: "TikTok Pixel",
        provider: "TikTok Technology Limited, 10 Earlsfort Terrace, Dublin, D02 T380, Irland",
        country: "Drittländer möglich, u. a. USA, Singapur, China",
        purpose: "Messung von Werbeerfolgen und Zielgruppen für Werbung auf TikTok",
        cookies: "_ttp, _tt_enable_cookie, ttcsid*",
        duration: "bis zu 13 Monate",
        privacyUrl: "https://www.tiktok.com/legal/privacy-policy-eea",
      },
      hosts: hosts({
        script: ["https://analytics.tiktok.com"],
        connect: ["https://analytics.tiktok.com"],
        img: ["https://analytics.tiktok.com"],
      }),
      tags: [
        {
          id: "wws-tiktok",
          category: i.tiktokCategory,
          inline:
            '!function(w,d,t){w.TiktokAnalyticsObject=t;var ttq=w[t]=w[t]||[];ttq.methods=["page","track","identify","instances","debug","on","off","once","ready","alias","group","enableCookie","disableCookie","holdConsent","revokeConsent","grantConsent"];ttq.setAndDefer=function(t,e){t[e]=function(){t.push([e].concat(Array.prototype.slice.call(arguments,0)))}};for(var i=0;i<ttq.methods.length;i++)ttq.setAndDefer(ttq,ttq.methods[i]);ttq.instance=function(t){for(var e=ttq._i[t]||[],n=0;n<ttq.methods.length;n++)ttq.setAndDefer(e,ttq.methods[n]);return e};ttq.load=function(e,n){var r="https://analytics.tiktok.com/i18n/pixel/events.js";ttq._i=ttq._i||{};ttq._i[e]=[];ttq._i[e]._u=r;ttq._t=ttq._t||{};ttq._t[e]=+new Date;ttq._o=ttq._o||{};ttq._o[e]=n||{};var s=d.createElement("script");s.type="text/javascript";s.async=!0;s.src=r+"?sdkid="+e+"&lib="+t;var a=d.getElementsByTagName("script")[0];a.parentNode.insertBefore(s,a)};' +
            `ttq.load(${json(i.tiktokPixelId)});ttq.page();}(window,document,"ttq");`,
        },
      ],
    });
  }

  if (i.pinterestTagId) {
    out.push({
      id: "pinterest",
      category: i.pinterestCategory,
      info: {
        name: "Pinterest Tag",
        provider:
          "Pinterest Europe Ltd., Palmerston House, 2nd Floor, Fenian Street, Dublin 2, Irland",
        country: "USA (EU-US Data Privacy Framework)",
        purpose: "Messung von Werbeerfolgen und Zielgruppen für Werbung auf Pinterest",
        cookies: "_pin_unauth, _pinterest_ct_ua, _epik",
        duration: "bis zu 1 Jahr",
        privacyUrl: "https://policy.pinterest.com/de/privacy-policy",
      },
      hosts: hosts({
        script: ["https://s.pinimg.com"],
        connect: ["https://ct.pinterest.com"],
        img: ["https://ct.pinterest.com"],
      }),
      tags: [
        {
          id: "wws-pinterest",
          category: i.pinterestCategory,
          inline:
            '!function(e){if(!window.pintrk){window.pintrk=function(){window.pintrk.queue.push(Array.prototype.slice.call(arguments))};var n=window.pintrk;n.queue=[],n.version="3.0";var t=document.createElement("script");t.async=!0,t.src=e;var r=document.getElementsByTagName("script")[0];r.parentNode.insertBefore(t,r)}}("https://s.pinimg.com/ct/core.js");' +
            `pintrk('load',${json(i.pinterestTagId)});pintrk('page');`,
        },
      ],
    });
  }

  return out;
}

/** Hosts aller aktiven Dienste – für die CSP des Shops */
export function serviceHosts(cfg: ConsentConfig): ServiceHosts {
  const all = hosts({});
  for (const s of activeServices(cfg)) {
    for (const key of Object.keys(all) as (keyof ServiceHosts)[]) all[key].push(...s.hosts[key]);
  }
  for (const key of Object.keys(all) as (keyof ServiceHosts)[]) all[key] = [...new Set(all[key])];
  return all;
}

/**
 * Aktive Dienste in ihre Kategorien eintragen (Präferenz-Center, Widerruf, Datenschutz) –
 * vorhandene Einträge mit gleichem Namen bleiben, wie der Händler sie beschrieben hat.
 */
export function withServices(cfg: ConsentConfig): ConsentConfig {
  const active = activeServices(cfg);
  if (active.length === 0) return cfg;
  return {
    ...cfg,
    categories: cfg.categories.map((c) => {
      const add = active
        .filter((s) => s.category === c.key || (s.category === null && c.required))
        .map((s) => s.info)
        .filter((info) => !c.services.some((own) => own.name === info.name));
      return add.length > 0 ? { ...c, services: [...c.services, ...add] } : c;
    }),
  };
}

/**
 * Braucht diese Konfiguration einen Banner? Ja, sobald ein Dienst eingetragen ist (auch Google im
 * Modus „advanced“ – ohne Banner könnte niemand einwilligen) oder eine optionale Kategorie eigene
 * Dienste nennt. Ohne Tracking zeigt der Shop keinen Banner (K2).
 */
export function needsBanner(cfg: ConsentConfig): boolean {
  return (
    activeServices(cfg).length > 0 ||
    cfg.categories.some((c) => !c.required && c.services.length > 0)
  );
}
