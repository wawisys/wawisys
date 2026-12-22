/*
 * Zahlungserinnerungen bei Vorkasse (Phase O, Sprint O1) – reine Regeln. Stufen: erste
 * Erinnerung, optional eine letzte, optional danach automatisch stornieren. Fällig wird die
 * nächste Stufe nach ihrem Tag ab Bestellung, frühestens aber im Abstand der Einstellung nach der
 * vorigen Erinnerung – so bekommt eine alte Bestellung nicht alle Stufen in einer Stunde, wenn
 * die Erinnerungen erst später eingeschaltet werden.
 */

export interface ReminderSettings {
  enabled: boolean;
  firstDays: number;
  /** null = nur eine Erinnerung */
  secondDays: number | null;
  /** null = nie automatisch stornieren */
  cancelDays: number | null;
}

export const DEFAULT_REMINDER_SETTINGS: ReminderSettings = {
  enabled: false,
  firstDays: 7,
  secondDays: 14,
  cancelDays: 21,
};

export const REMINDER_LIMITS = { first: 60, second: 90, cancel: 120 } as const;

const DAY_MS = 24 * 60 * 60 * 1000;

/** Eingaben prüfen – deutsche Meldung oder null */
export function checkReminderSettings(s: ReminderSettings): string | null {
  if (!Number.isInteger(s.firstDays) || s.firstDays < 1 || s.firstDays > REMINDER_LIMITS.first)
    return `Erste Erinnerung: 1 bis ${REMINDER_LIMITS.first} Tage nach der Bestellung.`;
  if (s.secondDays !== null) {
    if (!Number.isInteger(s.secondDays) || s.secondDays > REMINDER_LIMITS.second)
      return `Letzte Erinnerung: höchstens ${REMINDER_LIMITS.second} Tage nach der Bestellung.`;
    if (s.secondDays <= s.firstDays) return "Die letzte Erinnerung muss nach der ersten kommen.";
  }
  if (s.cancelDays !== null) {
    if (!Number.isInteger(s.cancelDays) || s.cancelDays > REMINDER_LIMITS.cancel)
      return `Stornieren: höchstens ${REMINDER_LIMITS.cancel} Tage nach der Bestellung.`;
    if (s.cancelDays <= (s.secondDays ?? s.firstDays))
      return "Storniert wird erst nach der letzten Erinnerung.";
  }
  return null;
}

/** Wie viele Erinnerungen es insgesamt gibt (1 oder 2) */
export const reminderCount = (s: ReminderSettings) => (s.secondDays === null ? 1 : 2);

/** Tag der Stufe ab Bestellung: 0 = erste Erinnerung, 1 = letzte, 2 = Storno */
function stageDay(s: ReminderSettings, stage: number): number | null {
  if (stage === 0) return s.firstDays;
  if (stage === 1 && s.secondDays !== null) return s.secondDays;
  return s.cancelDays;
}

export type ReminderStep = { kind: "remind"; last: boolean } | { kind: "cancel" } | null;

/**
 * Nächster fälliger Schritt einer offenen Vorkasse-Bestellung. `sent` zählt auch Erinnerungen
 * von Hand mit; sind alle verschickt, kommt nur noch das Storno (falls eingestellt).
 */
export function nextReminderStep(
  s: ReminderSettings,
  order: { createdAt: Date; sent: number; remindedAt: Date | null },
  now: Date,
): ReminderStep {
  if (!s.enabled) return null;
  const total = reminderCount(s);
  const stage = Math.min(order.sent, total);
  const isCancel = stage === total;
  const day = isCancel ? s.cancelDays : stageDay(s, stage);
  if (day === null) return null;
  if (now.getTime() - order.createdAt.getTime() < day * DAY_MS) return null;
  if (stage > 0 && order.remindedAt) {
    const previousDay = stageDay(s, stage - 1)!;
    if (now.getTime() - order.remindedAt.getTime() < (day - previousDay) * DAY_MS) return null;
  }
  return isCancel ? { kind: "cancel" } : { kind: "remind", last: stage === total - 1 };
}

/**
 * Storno-Termin, den die letzte Erinnerung nennt: Abstand zwischen letzter Erinnerung und Storno
 * ab dem Versand dieser Erinnerung. null, wenn nicht automatisch storniert wird.
 */
export function cancelDeadline(s: ReminderSettings, remindedAt: Date): Date | null {
  if (!s.enabled || s.cancelDays === null) return null;
  const last = s.secondDays ?? s.firstDays;
  return new Date(remindedAt.getTime() + (s.cancelDays - last) * DAY_MS);
}
