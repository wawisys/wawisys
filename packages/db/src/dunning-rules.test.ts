import { describe, expect, it } from "vitest";
import {
  cancelDeadline,
  checkReminderSettings,
  DEFAULT_REMINDER_SETTINGS,
  nextReminderStep,
  type ReminderSettings,
} from "./dunning-rules.js";

const on: ReminderSettings = { ...DEFAULT_REMINDER_SETTINGS, enabled: true };
const created = new Date("2026-12-01T10:00:00Z");
const day = (n: number, hours = 0) => new Date(created.getTime() + (n * 24 + hours) * 3600_000);

describe("checkReminderSettings", () => {
  it("Standard ist gültig, Reihenfolge und Grenzen werden geprüft", () => {
    expect(checkReminderSettings(on)).toBeNull();
    expect(checkReminderSettings({ ...on, secondDays: null, cancelDays: null })).toBeNull();
    expect(checkReminderSettings({ ...on, firstDays: 0 })).toMatch(/1 bis 60/);
    expect(checkReminderSettings({ ...on, firstDays: 7.5 })).toMatch(/1 bis 60/);
    expect(checkReminderSettings({ ...on, secondDays: 7 })).toBe(
      "Die letzte Erinnerung muss nach der ersten kommen.",
    );
    expect(checkReminderSettings({ ...on, cancelDays: 14 })).toBe(
      "Storniert wird erst nach der letzten Erinnerung.",
    );
    expect(checkReminderSettings({ ...on, secondDays: null, cancelDays: 7 })).toBe(
      "Storniert wird erst nach der letzten Erinnerung.",
    );
    expect(checkReminderSettings({ ...on, cancelDays: 121 })).toMatch(/höchstens 120/);
  });
});

describe("nextReminderStep", () => {
  const at = (sent: number, remindedAt: Date | null, now: Date, s = on) =>
    nextReminderStep(s, { createdAt: created, sent, remindedAt }, now);

  it("ausgeschaltet: nichts", () => {
    expect(at(0, null, day(30), DEFAULT_REMINDER_SETTINGS)).toBeNull();
  });

  it("Tag 7 erste, Tag 14 letzte Erinnerung, Tag 21 Storno", () => {
    expect(at(0, null, day(6, 23))).toBeNull();
    expect(at(0, null, day(7))).toEqual({ kind: "remind", last: false });
    expect(at(1, day(7), day(13, 23))).toBeNull();
    expect(at(1, day(7), day(14))).toEqual({ kind: "remind", last: true });
    expect(at(2, day(14), day(20, 23))).toBeNull();
    expect(at(2, day(14), day(21))).toEqual({ kind: "cancel" });
  });

  it("später eingeschaltet: Abstände zählen ab der vorigen Erinnerung", () => {
    // Bestellung 30 Tage alt: erst die erste Erinnerung, die letzte frühestens 7 Tage danach
    expect(at(0, null, day(30))).toEqual({ kind: "remind", last: false });
    expect(at(1, day(30), day(31))).toBeNull();
    expect(at(1, day(30), day(37))).toEqual({ kind: "remind", last: true });
    expect(at(2, day(37), day(43))).toBeNull();
    expect(at(2, day(37), day(44))).toEqual({ kind: "cancel" });
  });

  it("nur eine Erinnerung, ohne Storno", () => {
    const one = { ...on, secondDays: null, cancelDays: null };
    expect(at(0, null, day(7), one)).toEqual({ kind: "remind", last: true });
    expect(at(1, day(7), day(90), one)).toBeNull();
  });

  it("eine Erinnerung, dann Storno", () => {
    const s = { ...on, secondDays: null, cancelDays: 10 };
    expect(at(1, day(7), day(9))).toBeNull(); // Standard: letzte Erinnerung erst an Tag 14
    expect(at(1, day(7), day(9, 23), s)).toBeNull();
    expect(at(1, day(7), day(10), s)).toEqual({ kind: "cancel" });
  });

  it("Erinnerung von Hand verschiebt das Storno", () => {
    expect(at(2, day(20), day(21))).toBeNull();
    expect(at(2, day(20), day(27))).toEqual({ kind: "cancel" });
  });
});

describe("cancelDeadline", () => {
  it("Abstand letzte Erinnerung → Storno ab dem Versand", () => {
    expect(cancelDeadline(on, day(14))).toEqual(day(21));
    expect(cancelDeadline({ ...on, secondDays: null, cancelDays: 10 }, day(7))).toEqual(day(10));
    expect(cancelDeadline({ ...on, cancelDays: null }, day(14))).toBeNull();
    expect(cancelDeadline(DEFAULT_REMINDER_SETTINGS, day(14))).toBeNull();
  });
});
