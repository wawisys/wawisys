import { describe, expect, it } from "vitest";
import { reorderNotice } from "./reorder";

describe("Nachbestellen: Nachricht an die Firma (M21)", () => {
  const none = { created: 0, sent: [], waiting: [], failed: [] };

  it("nur, wenn etwas zu tun ist", () => {
    expect(reorderNotice(none)).toBeNull();
    expect(reorderNotice({ ...none, sent: ["EK-1 bei A"] })).toBeNull();
  });

  it("nennt Freigaben und Fehler", () => {
    expect(reorderNotice({ ...none, waiting: ["EK-1 bei A"] })?.subject).toMatch(/eine Bestellung/);
    expect(reorderNotice({ ...none, waiting: ["a", "b"] })?.subject).toMatch(/2 Bestellungen/);
    const notice = reorderNotice({ ...none, waiting: ["EK-1 bei A"], failed: ["EK-2 bei B: x"] })!;
    expect(notice.subject).toMatch(/bitte prüfen/);
    expect(notice.text).toContain("Hat nicht geklappt:\n- EK-2 bei B: x");
  });
});
