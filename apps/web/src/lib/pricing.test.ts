import { describe, expect, it } from "vitest";
import { euro, monthlyEquivalent, PLANS, pricingAnswer, savingPercent, signupUrl } from "./pricing";
import { FAQ } from "./site";

const plan = (id: string) => PLANS.find((p) => p.id === id)!;

describe("Tarife", () => {
  it("Preise im deutschen Format", () => {
    expect(euro(190)).toBe("1,90 €");
    expect(euro(1000)).toBe("10 €");
    expect(euro(1290)).toBe("12,90 €");
    expect(euro(25000)).toBe("250 €");
  });

  it("Monatsbetrag und Ersparnis bei jährlicher Zahlung wie vorgegeben", () => {
    expect(
      [plan("start"), plan("shop"), plan("team")].map((p) => euro(monthlyEquivalent(p))),
    ).toEqual(["0,83 €", "8,33 €", "20,83 €"]);
    expect(PLANS.map(savingPercent)).toEqual([56, 35, 30]);
  });

  it("genau ein Tarif ist hervorgehoben: Shop", () => {
    expect(PLANS.filter((p) => p.popular).map((p) => p.id)).toEqual(["shop"]);
  });

  it("Registrierung mit Tarif und Abrechnung", () => {
    expect(signupUrl("team", "yearly")).toBe(
      "https://app.wawisys.com/registrieren?plan=team&billing=yearly",
    );
  });
});

describe("FAQ zu den Preisen", () => {
  it("Antwort aus denselben Zahlen wie die Karten", () => {
    expect(pricingAnswer()).toBe(
      "Ab 1,90 € im Monat oder 10 € im Jahr – mit eigener Domain. Der Shop-Tarif kostet 12,90 € im Monat oder 100 € im Jahr und enthält unbegrenzte Bestellungen, 2 Nutzer, API sowie Rollen und Rechte. Für Teams bis 5 Nutzer gibt es den Team-Tarif für 29,90 € im Monat oder 250 € im Jahr. In keinem Tarif nehmen wir eine Umsatzbeteiligung. Alle Preise zzgl. USt.",
    );
  });

  it("Tarifwechsel und Start-Grenze folgen direkt auf die Preisfrage", () => {
    expect(FAQ.slice(0, 3).map((item) => item.q)).toEqual([
      "Was kostet wawisys?",
      "Kann ich den Tarif wechseln?",
      "Was passiert, wenn ich im Start-Tarif mehr als 20 Bestellungen habe?",
    ]);
  });

  it("keine Platzhalter mehr", () => {
    for (const item of FAQ) expect(item.a).not.toMatch(/\[/);
  });
});
