import type { ConsentConfig } from "./schema";
import { withServices } from "./services";

/*
 * Baustein „Cookies und Dienste“ für die Datenschutzerklärung (Sprint K2). Aus der Konfiguration
 * des Banners: je Kategorie die eingesetzten Dienste mit Anbieter, Zweck, Cookies, Speicherdauer,
 * Drittland und Datenschutzhinweisen – im Textformat der Rechtstexte (# Überschrift, ## Unter-
 * überschrift, - Liste). Der Händler verantwortet seinen Text selbst; das ist ein Vorschlag.
 */

export const PRIVACY_HEADING = "Cookies und Dienste in diesem Shop";

export function privacySection(cfg: ConsentConfig): string {
  const config = withServices(cfg);
  const lines: string[] = [
    `# ${PRIVACY_HEADING}`,
    "",
    "Wir setzen Cookies und vergleichbare Technologien ein. Unbedingt notwendige Cookies sind für den Betrieb des Shops erforderlich (§ 25 Abs. 2 Nr. 2 TDDDG, Art. 6 Abs. 1 lit. f DSGVO). Alle anderen setzen wir nur mit Ihrer Einwilligung ein (§ 25 Abs. 1 TDDDG, Art. 6 Abs. 1 lit. a DSGVO). Ihre Auswahl können Sie jederzeit über „Cookie-Einstellungen“ am Ende jeder Seite ändern oder widerrufen; der Widerruf gilt für die Zukunft.",
  ];
  for (const category of config.categories) {
    if (category.services.length === 0) continue;
    lines.push("", `## ${category.title}${category.required ? " (immer aktiv)" : ""}`);
    if (category.description) lines.push("", category.description);
    for (const s of category.services) {
      const facts = [
        s.provider ? `Anbieter: ${s.provider}` : null,
        s.purpose ? `Zweck: ${s.purpose}` : null,
        s.cookies ? `Cookies: ${s.cookies}` : null,
        s.duration ? `Speicherdauer: ${s.duration}` : null,
        s.country ? `Übermittlung in Drittländer: ${s.country}` : null,
        s.privacyUrl ? `Datenschutzhinweise: ${s.privacyUrl}` : null,
      ].filter((f): f is string => f !== null);
      lines.push("", s.name, ...facts.map((f) => `- ${f}`));
    }
  }
  return lines.join("\n");
}

/**
 * Abschnitt in den Text der Datenschutzerklärung übernehmen: ersetzt einen vorhandenen Abschnitt
 * mit derselben Überschrift (bis zur nächsten Hauptüberschrift „# “), sonst ans Ende.
 */
export function mergePrivacySection(text: string, section: string): string {
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  const start = lines.findIndex((l) => l.trim() === `# ${PRIVACY_HEADING}`);
  if (start === -1) return text.trim() ? `${text.trimEnd()}\n\n${section}\n` : `${section}\n`;
  let end = lines.findIndex((l, i) => i > start && /^# /.test(l));
  if (end === -1) end = lines.length;
  const before = lines.slice(0, start).join("\n").trimEnd();
  const after = lines.slice(end).join("\n").trim();
  return [before, section, after].filter(Boolean).join("\n\n") + "\n";
}
