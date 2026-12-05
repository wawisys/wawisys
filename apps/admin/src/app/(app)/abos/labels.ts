import type { BadgeTone } from "@wawisys/ui";

/** Status eines Abos im Admin */
export const SUBSCRIPTION_STATUS: Record<string, { label: string; tone: BadgeTone }> = {
  active: { label: "Läuft", tone: "brand" },
  paused: { label: "Pausiert", tone: "warning" },
  cancelled: { label: "Gekündigt", tone: "info" },
  ended: { label: "Beendet", tone: "neutral" },
  failed: { label: "Zahlung gescheitert", tone: "danger" },
};

/** Status einer Lieferung */
export const CYCLE_STATUS: Record<string, string> = {
  scheduled: "geplant",
  paid: "bezahlt",
  skipped: "ausgefallen",
  failed: "nicht bezahlt",
};

/** Einträge im Verlauf */
export const EVENT_LABELS: Record<string, string> = {
  created: "Abgeschlossen",
  renewed: "Verlängert",
  renewed_now: "Verlängerung von Hand ausgelöst",
  skipped: "Lieferung ausgefallen",
  rescheduled: "Termin verschoben",
  paused: "Pausiert",
  resumed: "Fortgesetzt",
  cancelled: "Gekündigt",
  retention_accepted: "Angebot statt Kündigung angenommen",
  gift_added: "Geschenk beigelegt",
  gift_missing: "Geschenk fehlte (kein Bestand)",
  prepaid_ending: "Hinweis: letzte bezahlte Lieferung",
  prepaid_renewed: "Weitere Lieferungen gekauft",
  box_changed: "Box neu zusammengestellt",
  cancellation_rejected: "Kündigung abgelehnt",
  ended: "Beendet",
  payment_failed: "Abbuchung fehlgeschlagen",
  payment_method_updated: "Zahlungsart geändert",
  interval_changed: "Intervall geändert",
  quantity_changed: "Menge geändert",
  swapped: "Artikel getauscht",
  one_time_added: "Einmal-Artikel dazu",
  one_time_removed: "Einmal-Artikel entfernt",
  address_changed: "Lieferadresse geändert",
  waiting_for_stock: "Wartet auf Bestand",
  lines_dropped: "Artikel entfallen",
  confirmation_resent: "Bestätigung erneut gesendet",
};

export const ACTOR_LABELS: Record<string, string> = {
  customer: "Kunde",
  merchant: "Händler",
  system: "System",
};
