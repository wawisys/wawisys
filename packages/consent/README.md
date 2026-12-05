# @wawisys/consent

Mandantenfähiges Cookie-Banner & Präferenz-Center für wawisys-Shops.
Design und Funktionsumfang wie das WooCommerce-Plugin „Luy Consent“, umgesetzt für Next.js 16, React 19, Drizzle/PostgreSQL mit RLS und Zod.

- Cookie-Leiste + Präferenz-Center (Reiter links, Schalter, Cookie-Details, 3 Buttons)
- Alles pro Mandant konfigurierbar: Design (18 Farben, Größen, Schrift, Logo), Texte, Kategorien, Dienste
- Google Consent Mode v2 (Defaults im `<head>`, Sofort-Update aus Cookie), Meta-Consent
- Skripte erst nach Einwilligung (`<ConsentScript>`), Widerruf löscht Cookies
- Consent-Log mit gekürzter IP, UA-Hash, Statistik, CSV-Export, Aufbewahrungsfrist
- Barrierefrei: Fokus-Falle, ESC, Pfeiltasten in den Reitern, `role="switch"`
- Getestet: 31 Tests (Schema, Runtime, UI, Server, DB inkl. RLS via PGlite)

## Einbau mit Claude Code (VS Code)

1. Ordner `packages/consent` und `.claude/` aus dem ZIP ins Monorepo-Root kopieren (bestehendes `.claude/` wird ergänzt, nicht ersetzt).
2. `pnpm install`
3. In VS Code Claude Code öffnen und eingeben:
   ```
   /consent-integrate
   ```
   oder schrittweise: `/consent-integrate db`, `… shop`, `… admin`, `… mcp`.
4. Claude Code liest den Skill `consent-module`, passt Tabellen/RLS an eure Konventionen an, baut Shop-Einbindung, Log-Route und die Admin-Seite mit euren UI-Komponenten.

## Manuell nutzen

```tsx
// apps/shop/app/layout.tsx (Server Component)
import {
  ConsentHead,
  ConsentProvider,
  ConsentUI,
  ConsentSettingsLink,
} from "@wawisys/consent/react";
import { toPublicConfig } from "@wawisys/consent";
import { getConsentConfig } from "@wawisys/consent/server";
import "@wawisys/consent/styles.css";

const cfg = await withTenant(tenantId, (db) => getConsentConfig(db, tenantId));

<html lang="de">
  <head>
    <ConsentHead config={cfg} />
  </head>
  <body>
    <ConsentProvider config={toPublicConfig(cfg)} logUrl="/api/consent">
      {children}
      <ConsentUI shopName={shop.name} />
    </ConsentProvider>
  </body>
</html>;
```

```ts
// apps/shop/app/api/consent/route.ts
import {
  createConsentLogHandler,
  getConsentConfig,
  insertConsentLog,
} from "@wawisys/consent/server";

export const POST = createConsentLogHandler({
  resolveTenantId: (req) => resolveTenantFromHost(new URL(req.url).host),
  loadConfig: (t) => withTenant(t, (db) => getConsentConfig(db, t)),
  insertLog: (t, row) => withTenant(t, (db) => insertConsentLog(db, row)),
  hashSecret: process.env.CONSENT_HASH_SECRET!,
});
```

```tsx
// Tracking nur nach Einwilligung
<ConsentScript category="marketing" src="https://static.klaviyo.com/onsite/js/klaviyo.js?company_id=XYZ" />
<ConsentScript category="statistics" inline={`/* Hotjar-Snippet */`} />
```

## Feste Dienste (Sprint K1)

Händler tragen nur Kennungen ein (`integrations`), keinen Code. `src/services.ts` kennt je Dienst
Lade-Code, Hosts, Cookies und Datenschutz-Angaben: Google (GA4/Ads), Meta, Matomo (Cloud oder
eigener Server), TikTok, Pinterest.

- `activeServices(cfg)` – alle Dienste mit Kennung, `buildConsentTags(cfg)` – ihre Tags
- `serviceHosts(cfg)` – Hosts für die CSP (die Storefront setzt sie je Shop im Proxy)
- `withServices(cfg)` – trägt aktive Dienste in ihre Kategorie ein (Präferenz-Center, Widerruf);
  `toPublicConfig` macht das schon
- `needsBanner(cfg)` – braucht ein Dienst eine Einwilligung?

Neuer Dienst: Eintrag in `activeServices`, Felder im `IntegrationsSchema`, Test in
`test/services.test.ts`, Felder im Admin-Formular.

## Umgebungsvariablen

| Variable              | Zweck                                                       |
| --------------------- | ----------------------------------------------------------- |
| `CONSENT_HASH_SECRET` | Geheimnis für den User-Agent-Hash im Log (mind. 32 Zeichen) |

## Tests

```
pnpm --filter @wawisys/consent test
pnpm --filter @wawisys/consent typecheck
```
