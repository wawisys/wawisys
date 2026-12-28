/*
 * Harmonisierte Mitteilung über das gesetzliche Gewährleistungsrecht (Art. 22a der Richtlinie
 * 2011/83/EU, Durchführungsverordnung (EU) 2025/1960, Anhang I): Pflicht im Verkauf an Verbraucher
 * seit 27.09.2026. Gestaltung und Text sind vorgegeben und dürfen nicht verändert werden, deshalb
 * liegen die Dateien der EU-Kommission unverändert bei:
 * - apps/storefront/src/assets/gesetzliche-gewaehrleistung.svg (Shop, RGB, Text als Pfade)
 * - apps/admin/assets/recht/gesetzliche-gewaehrleistung.pdf (Anhang der Bestellbestätigung)
 * Quelle: https://commission.europa.eu/publications/practical-guidelines-and-high-resolution-vector-files-eu-notice-and-label-product-guarantees_en
 */

/** Seite im Shop mit der vollständigen Mitteilung */
export const WARRANTY_PATH = "gewaehrleistung";

/** Satz, hinter dem die Mitteilung steht (Leitlinien der Kommission, Abschnitt 2.3) */
export const WARRANTY_LABEL = "Deine gesetzlichen Gewährleistungsrechte";

/** Ziel des QR-Codes; laut Leitlinien immer auch als anklickbarer Link */
export const WARRANTY_URL = "https://europa.eu/youreurope/garantien";

/** Wortlaut der Mitteilung für Vorleseprogramme */
export const WARRANTY_TEXT = [
  "Gesetzliche Gewährleistung.",
  "Mindestens zwei Jahre gesetzliche Gewährleistung der Vertragsmäßigkeit für Waren, die in der Europäischen Union verkauft werden.",
  "Verbraucherinnen und Verbraucher können ihre Rechte im Rahmen des gesetzlichen Gewährleistungsrechts geltend machen, z. B. wenn die Waren nicht der Beschreibung entsprechen, nicht bestimmungsgemäß funktionieren.",
  "Verkäufer haften für jede Vertragswidrigkeit, die zum Zeitpunkt der Lieferung der Waren bestand und innerhalb des Zeitraums der gesetzlichen Gewährleistung erkennbar wird. Verkäufer müssen in solchen Fällen Folgendes anbieten: kostenlose Nachbesserung oder kostenlose Ersatzlieferung, in bestimmten Fällen eine Preisminderung oder eine vollständige Erstattung des Kaufpreises.",
  "In einigen Ländern gilt ein längerer Zeitraum für die gesetzliche Gewährleistung. Für gebrauchte Waren kann ein kürzerer Zeitraum gelten, jedoch nicht weniger als ein Jahr.",
  "Für weitere Informationen zu Ihren Rechten in einem bestimmten Land scannen Sie den nachstehenden QR-Code oder fragen Sie den Verkäufer. europa.eu/youreurope/garantien",
  "Was ist zu tun, wenn Sie vertragswidrige Waren erhalten? 1. Melden Sie dem Verkäufer das Problem so bald wie möglich. 2. Legen Sie einen Kaufnachweis vor, z. B. die Quittung, Rechnung oder einen Kontoauszug.",
  "Verkäufer und Hersteller können auch gewerbliche Garantien gewähren, die unabhängig von der gesetzlichen Gewährleistung gelten. Diese GARAN-Kennzeichnung zeigt beispielsweise, dass der Hersteller eine gewerbliche Haltbarkeitsgarantie ohne zusätzliche Kosten gewährt, die die gesamte Ware abdeckt.",
].join(" ");
