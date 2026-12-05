# Cookie-Banner (App „Cookie-Banner“) – Überblick

- **Paket:** `packages/consent` – Banner, Präferenz-Center, Consent Mode v2, Runtime, feste
  Dienste (`src/services.ts`), E-Commerce-Ereignisse (`src/commerce.ts`), Baustein
  Datenschutzerklärung (`src/privacy-text.ts`). Siehe `packages/consent/README.md`.
- **Shop:** `apps/storefront/src/app/site/[key]/layout.tsx` (Banner nur bei Bedarf),
  `src/lib/csp.ts` + `src/proxy.ts` (CSP je Shop).
- **Admin:** Einstellungen → Cookie-Banner (über Mehr → Apps), Vorschau unter `/vorschau/cookie-banner`.
- **app.wawisys.com:** `apps/admin/src/components/public-tracking.tsx` – nur Login und
  Registrieren, Kennungen beim Bauen (`MATOMO_URL`, `MATOMO_SITE_ID`, `GOOGLE_ADS_ID`,
  `GOOGLE_ADS_SIGNUP_LABEL`).
- **Entscheidungen:** 40, 41, 67–70.

## Neuen Dienst hinzufügen

1. Kennung(en) und Kategorie im `IntegrationsSchema` (`packages/consent/src/schema.ts`).
2. Eintrag in `activeServices` (`src/services.ts`): Lade-Code, Hosts, Cookies, Angaben.
3. Format der E-Commerce-Ereignisse in `SENDERS` (`src/commerce.ts`), falls der Dienst sie kennt.
4. Felder im Admin-Formular (`consent-form.tsx`), Tests in `packages/consent/test/`.

## Tests

- Einheiten: `pnpm --filter @wawisys/consent test`
- Browser (Playwright, gegen den lokalen Shop mit Entwicklungs-DB):
  `pnpm --filter @wawisys/storefront e2e` – ohne Einwilligung keine Tracking-Anfragen, nach
  Auswahl genau die gewählten Dienste, Widerruf löscht Cookies, axe ohne schwere Befunde.
  Screenshots für den Abgleich: `SHOTS=1 pnpm --filter @wawisys/storefront e2e`.
- Erstmalig: `pnpm --filter @wawisys/storefront exec playwright install chromium`.
