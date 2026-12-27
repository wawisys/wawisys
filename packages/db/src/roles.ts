/*
 * Rollen und Berechtigungen (Sprint C7, ENTSCHEIDUNGEN.md, Punkt 27). Eine Liste für alles:
 * Seiten, Server-Aktionen, Navigation, API-Schlüssel und Claude-Zugang prüfen dieselben
 * Berechtigungen – Claude darf für eine Person nie mehr als sie selbst. Ohne Datenbank, damit
 * auch der Browser (Navigation) sie nutzen kann.
 */

export const PERMISSIONS = {
  "products:read": "Artikel ansehen",
  "products:write": "Artikel anlegen und ändern",
  "stock:read": "Bestand ansehen",
  "stock:write": "Bestand buchen",
  "purchasing:read": "Einkauf ansehen",
  "purchasing:write": "Lieferanten und Einkaufsbestellungen",
  "orders:read": "Bestellungen ansehen",
  "orders:pay": "Zahlungseingang bestätigen",
  "orders:ship": "Bestellungen versenden",
  "orders:cancel": "Bestellungen stornieren und erstatten",
  "customers:read": "Kunden ansehen",
  "customers:write": "Kunden anlegen und ändern",
  "customers:export": "Kunden exportieren",
  "subscriptions:read": "Kundenabos ansehen",
  "subscriptions:write": "Abo-Pläne und Kundenabos verwalten",
  "discounts:write": "Rabattcodes verwalten",
  "newsletter:send": "Newsletter schreiben und versenden",
  "reviews:read": "Bewertungen ansehen",
  "reviews:write": "Bewertungen verwalten",
  "reports:read": "Umsätze sehen",
  "settings:write": "Firma, Shop, Versand und Rechtstexte",
  "domains:write": "Domains",
  "apikeys:write": "API-Schlüssel, Webhooks und Claude-Verbindungen",
  "import:run": "Umzug aus anderen Shops",
  "payments:write": "Zahlungsanbieter",
  "shop:publish": "Shop eröffnen und schließen",
  "shop:design": "Shop-Design gestalten und veröffentlichen, auch mit Claude",
  "team:write": "Team und Rollen",
  "apps:write": "Apps installieren und entfernen",
  "billing:write": "Tarif und Abrechnung",
  "automations:approve": "KI Automat ansehen, Läufe freigeben und anhalten",
  "automations:write": "KI Automat einschalten, Modus und Grenzen ändern",
} as const;

export type Permission = keyof typeof PERMISSIONS;
const ALL = Object.keys(PERMISSIONS) as Permission[];
const except = (...excluded: Permission[]) => ALL.filter((p) => !excluded.includes(p));

export const ROLES = {
  owner: {
    label: "Inhaber",
    description: "Alles, auch Zahlung, Tarif, Shop eröffnen und Team",
    permissions: ALL,
  },
  admin: {
    label: "Verwaltung",
    description:
      "Alles außer Team, Tarif, Zahlungszugang, Shop eröffnen/schließen und Einstellungen des KI Automaten",
    permissions: except(
      "team:write",
      "payments:write",
      "shop:publish",
      "billing:write",
      "automations:write",
    ),
  },
  warehouse: {
    label: "Lager",
    description: "Artikel ansehen, Bestand buchen, Einkauf ansehen, Wareneingang",
    permissions: ["products:read", "stock:read", "stock:write", "purchasing:read"],
  },
  shipping: {
    label: "Versand",
    description: "Bestellungen und Abos ansehen, Bestellungen versenden",
    permissions: ["orders:read", "orders:ship", "subscriptions:read"],
  },
  accounting: {
    label: "Buchhaltung",
    description: "Bestellungen, Rechnungen, Umsätze und Einkauf ansehen, Zahlung bestätigen",
    permissions: ["orders:read", "orders:pay", "reports:read", "purchasing:read"],
  },
  support: {
    label: "Kundenservice",
    description:
      "Kunden, Bestellungen und Abos ansehen, Kundendaten pflegen, Widerrufe sehen, Bewertungen verwalten",
    permissions: [
      "customers:read",
      "customers:write",
      "orders:read",
      "subscriptions:read",
      "reviews:read",
      "reviews:write",
    ],
  },
} as const satisfies Record<
  string,
  { label: string; description: string; permissions: readonly Permission[] }
>;

export type Role = keyof typeof ROLES;
export const ROLE_KEYS = Object.keys(ROLES) as Role[];

export function isRole(value: unknown): value is Role {
  return typeof value === "string" && Object.hasOwn(ROLES, value);
}

export function can(role: Role, permission: Permission): boolean {
  return (ROLES[role].permissions as readonly Permission[]).includes(permission);
}

export function permissionsOf(role: Role): Permission[] {
  return [...ROLES[role].permissions];
}

/**
 * Berechtigungen eines API-Schlüssels (seine Scopes): `orders:write` = bezahlt markieren und
 * versenden (nicht stornieren), `orders:read` schließt den Umsatzbericht ein. Ein Schlüssel mit allen Scopes darf auch den Umzug starten.
 */
export function permissionsOfScopes(scopes: readonly string[]): Permission[] {
  const result = new Set<Permission>();
  for (const scope of scopes) {
    if (scope === "orders:write") {
      result.add("orders:pay");
      result.add("orders:ship");
    } else if (scope === "orders:read") {
      // Umsatzberichte gab es mit orders:read schon vor den Rollen
      result.add("orders:read");
      result.add("reports:read");
    } else if (Object.hasOwn(PERMISSIONS, scope)) {
      result.add(scope as Permission);
    }
  }
  const all = [
    "products:read",
    "products:write",
    "stock:read",
    "stock:write",
    "orders:read",
    "orders:write",
    "customers:read",
    "customers:write",
  ];
  if (all.every((s) => scopes.includes(s))) result.add("import:run");
  return [...result];
}

/**
 * Die Scopes, die eine Rolle selbst abdeckt: Ein Schlüssel hat nie mehr Rechte als die Person,
 * die ihn angelegt hat – beim Anlegen geprüft und bei jeder Anfrage mit der heutigen Rolle.
 */
export function scopesWithinRole(scopes: readonly string[], role: Role): string[] {
  const own = new Set(permissionsOf(role));
  return scopes.filter((scope) => permissionsOfScopes([scope]).every((p) => own.has(p)));
}
