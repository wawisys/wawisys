/* Eigene Datei, damit die Abschnitte (sections/) sie ohne Kreisbezug zu theme.ts nutzen */

/** Grenzen der Texte – Admin-Formular, Claude und resolveTheme nutzen dieselben */
export const THEME_LIMITS = {
  heroTitle: 80,
  heroText: 200,
  heroCta: 30,
  usp: 40,
  usps: 3,
  textTitle: 60,
  textBody: 600,
} as const;
