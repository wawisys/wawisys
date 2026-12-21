/** Fehler des Exports als feste Codes in der Adresse – nie freier Text aus der URL */
export const EXPORT_ERRORS = {
  einstellungen: "Bitte zuerst die Angaben für DATEV speichern.",
  zeitraum: "Bitte einen gültigen Zeitraum wählen.",
  wirtschaftsjahr: "Der Zeitraum geht über das Wirtschaftsjahr hinaus – bitte teilen.",
  leer: "Im Zeitraum gibt es keine Rechnungen.",
  konto: "Für einen Steuersatz fehlt das Erlöskonto – bitte unten ergänzen.",
  zuviele: "Zu viele Rechnungen für ein ZIP – bitte einen kürzeren Zeitraum wählen.",
} as const;

export type ExportError = keyof typeof EXPORT_ERRORS;
