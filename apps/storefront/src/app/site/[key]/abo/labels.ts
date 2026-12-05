/** Status eines Abos, wie der Kunde ihn liest */
export const STATUS: Record<string, string> = {
  active: "läuft",
  paused: "pausiert",
  cancelled: "gekündigt",
  ended: "beendet",
  failed: "beendet (Zahlung)",
};

/** Status einer Lieferung */
export const DELIVERY: Record<string, string> = {
  scheduled: "geplant",
  paid: "bezahlt",
  skipped: "ausgefallen",
  failed: "nicht bezahlt",
};
