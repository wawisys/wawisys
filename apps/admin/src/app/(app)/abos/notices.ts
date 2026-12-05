/**
 * Erfolgsmeldungen der Abo-Aktionen (Sprint S5). Die Aktion leitet mit `?hinweis=<Kürzel>` auf
 * die Detailseite; dort steht der Text oben – der Bereich der Aktion verschwindet oft
 * (pausieren → fortsetzen). Nur bekannte Kürzel werden angezeigt.
 */
export const NOTICES = {
  skipped: "Nächste Lieferung übersprungen. Der Kunde bekommt eine Mail.",
  rescheduled: "Termin verschoben. Der Kunde bekommt eine Mail.",
  pausedIndefinitely: "Abo pausiert bis auf Weiteres. Der Kunde bekommt eine Mail.",
  paused: "Abo pausiert. Der Kunde bekommt eine Mail.",
  resumed: "Abo läuft wieder. Der Kunde bekommt eine Mail.",
  interval: "Intervall geändert. Der Kunde bekommt eine Mail.",
  quantity: "Menge geändert – gilt ab der nächsten Lieferung.",
  quantityLater:
    "Menge geändert – gilt ab der übernächsten Lieferung (die nächste ist schon bestellt).",
  swapped: "Artikel getauscht – gilt ab der nächsten Lieferung.",
  swappedLater:
    "Artikel getauscht – gilt ab der übernächsten Lieferung (die nächste ist schon bestellt).",
  address: "Lieferadresse geändert.",
  addressLater:
    "Lieferadresse geändert – die schon bestellte Lieferung bitte in der Bestellung anpassen.",
  cancelled: "Abo gekündigt. Der Kunde bekommt eine Mail.",
  accepted: "Kündigung übernommen. Der Kunde bekommt eine Bestätigung.",
  rejected: "Kündigung abgelehnt. Der Kunde bekommt eine Mail mit deinem Grund.",
  renewedCharge: "Bestellung angelegt – die Abbuchung läuft.",
  renewedInvoice: "Bestellung angelegt – der Kunde bekommt die Rechnung.",
  renewedStock: "Keine Bestellung: Es fehlt Bestand. Details im Verlauf.",
  renewedNone: "Keine Bestellung angelegt. Details im Verlauf.",
  resent: "Bestätigung wird erneut gesendet.",
  priceLowered: "Preis gesenkt – gilt ab der nächsten Lieferung. Der Kunde bekommt eine Mail.",
  priceAnnounced:
    "Preiserhöhung angekündigt – der Kunde bekommt eine Mail und kann bis dahin kündigen. Gilt ab der ersten Lieferung in 4 Wochen.",
  priceUnchanged: "Der Preis ist schon so.",
  created:
    "Abo angelegt. Der Kunde bekommt eine Begrüßung – mit Link zum Hinterlegen der Zahlungsart, falls gewählt.",
} as const;

export type Notice = keyof typeof NOTICES;
