/*
 * Unterauftragsverarbeiter für die Daten, die wawisys im Auftrag der Händler verarbeitet (AVV,
 * Anlage 2), und eigenständige Dienste, die keine Unterauftragsverarbeiter sind. Die Seite
 * /unterauftragsverarbeiter und das AVV-PDF lesen beide diese Liste. Änderungen kündigen wir den
 * Inhabern mindestens 30 Tage vorher an (AVV § 8) – also erst eintragen, dann ankündigen.
 */

export interface Subprocessor {
  name: string;
  sitz: string;
  zweck: string;
  datenstandort: string;
  /** Grundlage für eine Übermittlung außerhalb der EU/des EWR, sonst „keine Drittlandübermittlung“ */
  transfer: string;
}

export const SUBPROCESSORS: Subprocessor[] = [
  {
    name: "Mittwald CM Service GmbH & Co. KG",
    sitz: "Königsberger Straße 4–6, 32339 Espelkamp, Deutschland",
    zweck:
      "Hosting der Anwendung und der Shops (Server, Datenbank, Dateispeicher für Bilder und Rechnungen, Datensicherung), Versand der E-Mails, TLS-Zertifikate für eigene Domains",
    datenstandort: "Deutschland",
    transfer: "keine Drittlandübermittlung",
  },
];

export interface IndependentService {
  name: string;
  wann: string;
  rolle: string;
}

/**
 * Dienste mit eigenem Vertrag des Händlers bzw. eigener Verantwortung – bewusst nicht als
 * Unterauftragsverarbeiter geführt.
 */
export const INDEPENDENT_SERVICES: IndependentService[] = [
  {
    name: "Mollie B.V. (Amsterdam)",
    wann: "wenn der Händler Mollie für die Zahlungen im Shop verbindet",
    rolle:
      "Der Händler schließt den Vertrag mit Mollie selbst. Mollie verarbeitet Zahlungsdaten als eigener Verantwortlicher; das Geld fließt direkt an den Händler.",
  },
  {
    name: "Anthropic (Claude)",
    wann: "wenn der Händler Claude mit wawisys verbindet",
    rolle:
      "Claude ruft Daten nur auf Anweisung des Händlers ab und nur mit dessen Rechten. Die Übermittlung an Anthropic beruht auf dem Vertrag des Händlers mit Anthropic.",
  },
  {
    name: "Shopify, WooCommerce, Shopware, plentyONE, weclapp, Billbee",
    wann: "wenn der Händler einen Umzug aus diesen Systemen startet",
    rolle:
      "wawisys liest mit dem Zugang des Händlers dessen Daten aus dem bisherigen System; das bisherige System bleibt Vertragspartner des Händlers.",
  },
  {
    name: "PayPal (Europe) S.à r.l. et Cie, S.C.A. (Luxemburg)",
    wann: "beim Abschluss eines wawisys-Tarifs",
    rolle:
      "Betrifft nur die Abrechnung zwischen wawisys und dem Händler, nicht die Daten seiner Kunden. Siehe Datenschutzerklärung.",
  },
];
