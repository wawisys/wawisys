import { z } from "zod";
import { withServices } from "./services";

/**
 * Konfiguration pro Mandant. Wird als JSONB gespeichert und mit
 * `parseConsentConfig()` geladen. Fehlende Felder bekommen Standardwerte,
 * damit neue Optionen alte Datensätze nicht brechen.
 */

const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/, "Farbe als #RRGGBB angeben");

const safeUrl = z
  .string()
  .trim()
  // „//fremde-seite.de“ und „/\\…“ wären keine relativen Pfade, sondern fremde Hosts
  .refine(
    (v) => v === "" || /^\/(?![/\\])/.test(v) || /^https?:\/\/[^\s]+$/i.test(v),
    "Nur relative Pfade oder http(s)-URLs",
  );

export const GCM_SIGNALS = [
  "ad_storage",
  "ad_user_data",
  "ad_personalization",
  "analytics_storage",
  "functionality_storage",
  "personalization_storage",
] as const;
export type GcmSignal = (typeof GCM_SIGNALS)[number];

export const CONSENT_METHODS = ["accept", "reject", "custom"] as const;
export type ConsentMethod = (typeof CONSENT_METHODS)[number];

export const ServiceSchema = z.object({
  name: z.string().trim().min(1).max(120),
  provider: z.string().trim().max(160).default(""),
  purpose: z.string().trim().max(300).default(""),
  cookies: z.string().trim().max(500).default(""),
  duration: z.string().trim().max(80).default(""),
  privacyUrl: safeUrl.default(""),
  /** Drittland für die Datenschutzerklärung (K2), z. B. „USA (EU-US Data Privacy Framework)“ */
  country: z.string().trim().max(120).default(""),
});
export type ConsentService = z.infer<typeof ServiceSchema>;

export const CategorySchema = z.object({
  key: z
    .string()
    .trim()
    .regex(/^[a-z0-9][a-z0-9_-]{0,39}$/, "ID: a–z, 0–9, - oder _"),
  title: z.string().trim().min(1).max(120),
  description: z.string().trim().max(2000).default(""),
  required: z.boolean().default(false),
  gcm: z.array(z.enum(GCM_SIGNALS)).default([]),
  services: z.array(ServiceSchema).default([]),
});
export type ConsentCategory = z.infer<typeof CategorySchema>;

export const DesignSchema = z.object({
  position: z.enum(["bottom", "top"]).default("bottom"),
  bannerLayout: z.enum(["row", "stacked"]).default("row"),
  bannerMaxWidth: z.number().int().min(0).max(3000).default(0),
  bannerOverlay: z.boolean().default(false),
  bannerBorder: z.boolean().default(true),
  centerButtons: z.enum(["stacked", "inline"]).default("stacked"),
  modalWidth: z.number().int().min(480).max(1600).default(920),
  modalHeight: z.number().int().min(400).max(1200).default(760),
  modalRadius: z.number().int().min(0).max(40).default(0),
  btnRadius: z.number().int().min(0).max(40).default(0),
  btnHeight: z.number().int().min(32).max(80).default(50),
  btnUppercase: z.boolean().default(true),
  btnLetterSpacing: z.number().min(0).max(5).default(0.5),
  headingUppercase: z.boolean().default(true),
  fontFamily: z
    .string()
    .max(200)
    .regex(/^[a-zA-Z0-9 ,'"_-]*$/, "Ungültige Zeichen in der Schriftart")
    .default(""),
  fontSize: z.number().int().min(11).max(22).default(15),
  logoUrl: safeUrl.default(""),
  logoWidth: z.number().int().min(40).max(400).default(120),
  showClose: z.boolean().default(false),
  showFloating: z.boolean().default(true),
  floatingPosition: z.enum(["left", "right"]).default("left"),
  colors: z
    .object({
      bg: hex.default("#ffffff"),
      text: hex.default("#000000"),
      link: hex.default("#000000"),
      border: hex.default("#dddddd"),
      primaryBg: hex.default("#000000"),
      primaryText: hex.default("#ffffff"),
      secondaryBg: hex.default("#ffffff"),
      secondaryText: hex.default("#000000"),
      secondaryBorder: hex.default("#000000"),
      navBg: hex.default("#f2f2f2"),
      navText: hex.default("#333333"),
      navActiveBg: hex.default("#ffffff"),
      indicator: hex.default("#000000"),
      accent: hex.default("#000000"),
      toggleOn: hex.default("#000000"),
      toggleOff: hex.default("#757575"),
      alwaysActive: hex.default("#000000"),
      overlay: hex.default("#000000"),
    })
    .prefault({}),
  overlayOpacity: z.number().int().min(0).max(90).default(40),
});
export type ConsentDesign = z.infer<typeof DesignSchema>;

export const TextsSchema = z.object({
  bannerText: z
    .string()
    .max(2000)
    .default(
      "Wir verwenden eigene Cookies und Cookies von Drittanbietern, um die Nutzung unseres Onlineshops zu verstehen und zu verbessern, Inhalte an Ihre Vorlieben anzupassen und unsere Werbung zu personalisieren. Sie können alle Cookies akzeptieren, optionale Cookies ablehnen oder Ihre Auswahl in den Einstellungen festlegen. Ihre Auswahl können Sie jederzeit ändern. Mehr dazu in unserer",
    ),
  policyLabel: z.string().max(80).default("Cookie-Richtlinie"),
  policyUrl: safeUrl.default("/datenschutz"),
  btnSettings: z.string().max(60).default("Cookie-Einstellungen"),
  btnReject: z.string().max(60).default("Optionale Cookies deaktivieren"),
  btnAccept: z.string().max(60).default("Alle Cookies akzeptieren"),
  centerTitle: z.string().max(100).default("Datenschutz-Präferenz-Center"),
  introTitle: z.string().max(100).default("Ihre Privatsphäre"),
  introText: z
    .string()
    .max(4000)
    .default(
      "Cookies und ähnliche Technologien helfen uns, unseren Shop zuverlässig zu betreiben, ihn zu verbessern und Ihnen passende Angebote zu zeigen. Hier sehen Sie, welche Kategorien wir einsetzen, und können jede optionale Kategorie einzeln aktivieren oder deaktivieren. Unbedingt notwendige Cookies sind immer aktiv. Ihre Einwilligung können Sie jederzeit über den Link „Cookie-Einstellungen“ widerrufen.",
    ),
  introLinkLabel: z.string().max(80).default("Weitere Informationen"),
  introLinkUrl: safeUrl.default("/datenschutz"),
  labelAlways: z.string().max(40).default("Immer aktiv"),
  labelActive: z.string().max(40).default("Aktiv"),
  labelInactive: z.string().max(40).default("Inaktiv"),
  labelDetails: z.string().max(60).default("Cookie-Details"),
  labelNoServices: z
    .string()
    .max(200)
    .default("In dieser Kategorie setzen wir derzeit keine Dienste ein."),
  btnSave: z.string().max(60).default("Meine Auswahl bestätigen"),
  btnRejectAll: z.string().max(60).default("Optionale Cookies deaktivieren"),
  btnAcceptAll: z.string().max(60).default("Alle zulassen"),
  labelClose: z.string().max(40).default("Schließen"),
  floatingLabel: z.string().max(60).default("Cookie-Einstellungen"),
  thProvider: z.string().max(40).default("Anbieter"),
  thPurpose: z.string().max(40).default("Zweck"),
  thCookies: z.string().max(40).default("Cookies"),
  thDuration: z.string().max(40).default("Laufzeit"),
  thPrivacy: z.string().max(40).default("Datenschutzerklärung"),
});
export type ConsentTexts = z.infer<typeof TextsSchema>;

export const IntegrationsSchema = z.object({
  gcmEnabled: z.boolean().default(true),
  gcmWaitForUpdate: z.number().int().min(0).max(5000).default(500),
  gcmAdsDataRedaction: z.boolean().default(true),
  gcmUrlPassthrough: z.boolean().default(false),
  /** Google-Tag-IDs (G-…, AW-…), vom Modul geladen. Leer = nicht laden. */
  gtagIds: z.array(z.string().regex(/^(G|AW|GT|DC)-[A-Z0-9]+$/)).default([]),
  /**
   * Google-Ads-Conversion beim Kauf als „AW-…/Label“ (send_to aus Google Ads). Leer = keine.
   * Die AW-ID wird mitgeladen, auch wenn sie nicht unter gtagIds steht.
   */
  gtagAdsConversion: z
    .string()
    .trim()
    .regex(/^(AW-\d+\/[A-Za-z0-9_-]+)?$/, "Conversion als AW-…/Label, z. B. AW-123456789/AbC-dEf")
    .default(""),
  /** advanced = Tag lädt immer (cookielose Pings), basic = erst nach Einwilligung */
  // Standard „basic“: Der Tag lädt erst nach Einwilligung (TDDDG § 25) – „advanced“ nur bewusst
  gtagMode: z.enum(["advanced", "basic"]).default("basic"),
  gtagCategory: z.string().default("statistics"),
  /**
   * Google Tag Manager: Container-ID „GTM-…“. Lädt erst nach Einwilligung in gtmCategory; die
   * Tags im Container verwaltet der Händler bei Google. Leer = nicht laden.
   */
  gtmId: z
    .string()
    .trim()
    .regex(/^(GTM-[A-Z0-9]{4,12})?$/, "Container-ID wie GTM-ABC1234")
    .default(""),
  gtmCategory: z.string().default("marketing"),
  metaPixelId: z.string().regex(/^\d*$/).default(""),
  metaCategory: z.string().default("marketing"),
  /** Matomo (K1): Adresse der Instanz (Cloud oder selbst betrieben) und Website-ID */
  matomoUrl: z
    .string()
    .trim()
    .refine(
      (v) => v === "" || /^https:\/\/[^\s/?#]+(\/[^\s?#]*)?$/.test(v),
      "Matomo-Adresse mit https://",
    )
    .default(""),
  matomoSiteId: z
    .string()
    .regex(/^\d{0,6}$/, "Website-ID: nur Ziffern")
    .default(""),
  /** Optional: Cookie-Domain, z. B. *.example.de (gleiche Besucher-ID über Subdomains) */
  matomoCookieDomain: z
    .string()
    .trim()
    .regex(/^((\*\.)?[a-z0-9-]+(\.[a-z0-9-]+)+)?$/, "Domain wie *.example.de")
    .default(""),
  matomoCategory: z.string().default("statistics"),
  /** TikTok Pixel (K1): Pixel-ID aus dem TikTok Events Manager */
  tiktokPixelId: z
    .string()
    .regex(/^[A-Z0-9]{0,30}$/, "TikTok-Pixel-ID: Großbuchstaben und Ziffern")
    .default(""),
  tiktokCategory: z.string().default("marketing"),
  /** Pinterest Tag (K1): Tag-ID aus dem Pinterest-Werbekonto */
  pinterestTagId: z
    .string()
    .regex(/^\d{0,20}$/, "Pinterest-Tag-ID: nur Ziffern")
    .default(""),
  pinterestCategory: z.string().default("marketing"),
});
export type ConsentIntegrations = z.infer<typeof IntegrationsSchema>;

export const GeneralSchema = z.object({
  /** Wird erhöht, um alle Besucher erneut zu fragen. */
  version: z.number().int().min(1).default(1),
  cookieName: z
    .string()
    .regex(/^[A-Za-z0-9_-]{1,40}$/)
    .default("wws_consent"),
  cookieDays: z.number().int().min(1).max(395).default(365),
  logEnabled: z.boolean().default(true),
  logRetentionDays: z.number().int().min(30).max(3650).default(1095),
  reloadOnRevoke: z.boolean().default(true),
  /** Pfade, auf denen der Banner nicht automatisch erscheint (z. B. /impressum). */
  noAutoShowPaths: z.array(z.string().startsWith("/")).default([]),
});
export type ConsentGeneral = z.infer<typeof GeneralSchema>;

export const DEFAULT_CATEGORIES: ConsentCategory[] = [
  {
    key: "necessary",
    title: "Unbedingt notwendige Cookies",
    description:
      "Diese Cookies sind für den Betrieb des Shops erforderlich und können nicht deaktiviert werden, z. B. für Warenkorb, Merkliste, Login, Bestellprozess und das Speichern Ihrer Cookie-Auswahl.",
    required: true,
    gcm: [],
    services: [
      {
        name: "Shop-Sitzung",
        provider: "Shopbetreiber",
        purpose: "Warenkorb, Merkliste, Login und Bestellprozess",
        cookies: "session",
        duration: "Sitzung",
        privacyUrl: "",
        country: "",
      },
      {
        name: "Cookie-Einwilligung",
        provider: "Shopbetreiber",
        purpose: "Speichert Ihre Cookie-Auswahl",
        cookies: "wws_consent",
        duration: "12 Monate",
        privacyUrl: "",
        country: "",
      },
    ],
  },
  {
    key: "statistics",
    title: "Analyse-Cookies",
    description:
      "Mit diesen Cookies zählen wir Besuche und deren Herkunft, um die Leistung des Shops zu messen und zu verbessern.",
    required: false,
    gcm: ["analytics_storage"],
    services: [],
  },
  {
    key: "preferences",
    title: "Funktions- oder Anpassungs-Cookies",
    description:
      "Diese Cookies ermöglichen erweiterte Funktionen und eine persönlichere Gestaltung. Ohne sie funktionieren einige Dienste möglicherweise nicht vollständig.",
    required: false,
    gcm: ["functionality_storage", "personalization_storage"],
    services: [],
  },
  {
    key: "marketing",
    title: "Verhaltensbasierte Werbe-Cookies",
    description:
      "Diese Cookies können von uns und unseren Werbepartnern gesetzt werden, um ein Interessenprofil zu erstellen, Ihnen passende Werbung auf anderen Websites zu zeigen und den Erfolg von Kampagnen zu messen.",
    required: false,
    gcm: ["ad_storage", "ad_user_data", "ad_personalization"],
    services: [],
  },
];

export const ConsentConfigSchema = z
  .object({
    enabled: z.boolean().default(true),
    general: GeneralSchema.prefault({}),
    design: DesignSchema.prefault({}),
    texts: TextsSchema.prefault({}),
    categories: z.array(CategorySchema).min(1).default(DEFAULT_CATEGORIES),
    integrations: IntegrationsSchema.prefault({}),
  })
  .superRefine((cfg, ctx) => {
    const keys = cfg.categories.map((c) => c.key);
    const dup = keys.find((k, i) => keys.indexOf(k) !== i);
    if (dup) {
      ctx.addIssue({
        code: "custom",
        path: ["categories"],
        message: `Kategorie-ID „${dup}“ ist doppelt.`,
      });
    }
    // gtmCategory nur mit Container-ID prüfen: gespeicherte Konfigurationen ohne „marketing“
    // fielen sonst beim Lesen auf die Vorgaben zurück
    const fields: ("gtagCategory" | "metaCategory" | "gtmCategory")[] = [
      "gtagCategory",
      "metaCategory",
      ...(cfg.integrations.gtmId ? (["gtmCategory"] as const) : []),
    ];
    for (const field of fields) {
      if (!keys.includes(cfg.integrations[field])) {
        ctx.addIssue({
          code: "custom",
          path: ["integrations", field],
          message: `Kategorie „${cfg.integrations[field]}“ existiert nicht.`,
        });
      }
    }
  });
export type ConsentConfig = z.infer<typeof ConsentConfigSchema>;
export type ConsentConfigInput = z.input<typeof ConsentConfigSchema>;

/** Lädt eine gespeicherte Konfiguration robust (ungültig → Standard). */
export function parseConsentConfig(raw: unknown): ConsentConfig {
  const res = ConsentConfigSchema.safeParse(raw ?? {});
  return res.success ? res.data : ConsentConfigSchema.parse({});
}

export function defaultConsentConfig(): ConsentConfig {
  return ConsentConfigSchema.parse({});
}

/** Request-Body des Log-Endpoints. */
export const ConsentLogBodySchema = z.object({
  id: z.string().regex(/^[a-f0-9-]{16,40}$/i),
  method: z.enum(CONSENT_METHODS),
  c: z.record(z.string(), z.boolean()),
  path: z.string().max(255).optional(),
});
export type ConsentLogBody = z.infer<typeof ConsentLogBodySchema>;

/** Alles, was der Browser braucht – ohne interne Felder. */
export function toPublicConfig(cfg: ConsentConfig) {
  return {
    general: {
      version: cfg.general.version,
      cookieName: cfg.general.cookieName,
      cookieDays: cfg.general.cookieDays,
      logEnabled: cfg.general.logEnabled,
      reloadOnRevoke: cfg.general.reloadOnRevoke,
      noAutoShowPaths: cfg.general.noAutoShowPaths,
    },
    design: cfg.design,
    texts: cfg.texts,
    // Feste Dienste mit Kennung stehen automatisch in ihrer Kategorie (K1)
    categories: withServices(cfg).categories,
    gcmEnabled: cfg.integrations.gcmEnabled,
  };
}
export type PublicConsentConfig = ReturnType<typeof toPublicConfig>;
