import { describe, expect, it } from "vitest";
import {
  bannerKey,
  berlinAt,
  evaluateShopCheck,
  formatRunResult,
  weekOfferEnd,
  bannerLines,
  bannerTitleSize,
  BANNER_SHADE,
  berlinParts,
  configProblem,
  DEFAULT_MHD_WEEKLY,
  berlinHour,
  scheduledMailAt,
  scheduleProblem,
  dayInWeek,
  fillTexts,
  isoWeek,
  offerMailContent,
  rankCandidates,
  reached,
  STANDARD_TEXTS,
  textProblem,
  textsProblem,
  type BatchCandidate,
} from "./automation-rules.js";

const candidate = (over: Partial<BatchCandidate>): BatchCandidate => ({
  batchId: "b",
  variantId: "v",
  productTitle: "Kekse",
  label: "",
  batchNumber: "K-1",
  bestBefore: "2027-02-12",
  onHand: 120,
  listPrice: 499,
  dailySales: 1.5,
  hasImage: true,
  ...over,
});

describe("Zeitplan", () => {
  it("rechnet in Europe/Berlin, auch über die Zeitumstellung", () => {
    // 07:30 UTC im Winter = 08:30 Berlin, Mittwoch
    expect(berlinParts(new Date("2027-01-06T07:30:00Z"))).toEqual({
      date: "2027-01-06",
      weekday: 3,
      hour: 8,
    });
    // Sommer: 06:30 UTC = 08:30 Berlin
    expect(berlinParts(new Date("2027-07-07T06:30:00Z")).hour).toBe(8);
    expect(reached(new Date("2027-01-06T06:59:00Z"), 3, 8)).toBe(false);
    expect(reached(new Date("2027-01-06T07:00:00Z"), 3, 8)).toBe(true);
    expect(reached(new Date("2027-01-06T07:00:00Z"), 4, 8)).toBe(false);
  });

  it("Kalenderwoche nach ISO, auch am Jahreswechsel", () => {
    expect(isoWeek("2027-01-06")).toBe("2027-W01");
    expect(isoWeek("2026-12-31")).toBe("2026-W53");
    expect(isoWeek("2027-01-04")).toBe("2027-W01");
    expect(dayInWeek("2027-01-06", 4)).toBe("2027-01-07");
  });

  it("prüft die Einstellungen", () => {
    expect(configProblem(DEFAULT_MHD_WEEKLY)).toBeNull();
    expect(configProblem({ ...DEFAULT_MHD_WEEKLY, liveDay: 2 })).toMatch(/nach dem Vorbereiten/);
    expect(configProblem({ ...DEFAULT_MHD_WEEKLY, minDays: 10 })).toMatch(/Ende vor dem MHD/);
    expect(configProblem({ ...DEFAULT_MHD_WEEKLY, maxDays: 20 })).toMatch(/Höchste/);
  });
});

describe("Auswahl der Charge", () => {
  it("Beispiel aus dem Konzept: 120 Stück, 1,5 je Tag, Rang nach Rest × Preis", () => {
    const [best] = rankCandidates([candidate({})], DEFAULT_MHD_WEEKLY, "2027-01-07");
    // Letzter Verkaufstag 17 Tage vor dem MHD = 26.01., 19 Tage → 28,5 verkauft, 92 bleiben
    expect(best).toMatchObject({
      lastSaleDay: "2027-01-26",
      expectedRest: 92,
      percent: 20,
      offerPrice: 399,
      excluded: null,
    });
    expect(best!.rank).toBe(92 * 499);
  });

  it("schließt aus: ohne Bild, zu wenig, zu spät, zu früh, verkauft sich ohnehin", () => {
    const today = "2027-01-07";
    const verdicts = rankCandidates(
      [
        candidate({ batchId: "bild", hasImage: false }),
        candidate({ batchId: "wenig", onHand: 5 }),
        candidate({ batchId: "spaet", bestBefore: "2027-01-25" }),
        candidate({ batchId: "frueh", bestBefore: "2027-06-01" }),
        candidate({ batchId: "laeuft", dailySales: 20 }),
        candidate({ batchId: "klein", onHand: 30, dailySales: 0 }),
        candidate({ batchId: "gross", onHand: 200, dailySales: 0 }),
      ],
      DEFAULT_MHD_WEEKLY,
      today,
    );
    expect(verdicts.filter((v) => !v.excluded).map((v) => v.batchId)).toEqual(["gross", "klein"]);
    const reason = (id: string) => verdicts.find((v) => v.batchId === id)!.excluded;
    expect(reason("bild")).toBe("Artikel ohne Bild");
    expect(reason("wenig")).toBe("Weniger als 10 Stück");
    expect(reason("spaet")).toBe("Zu spät für das Wochenangebot");
    expect(reason("frueh")).toBe("MHD noch weit weg");
    expect(reason("laeuft")).toBe("Verkauft sich voraussichtlich ohne Angebot");
  });
});

describe("Textprüfung", () => {
  it("Standardtext besteht die eigene Prüfung", () => {
    expect(textsProblem(STANDARD_TEXTS)).toBeNull();
  });

  it("verwirft eigene Zahlen, Preise, Links, unbekannte Platzhalter und Gesundheitsversprechen", () => {
    expect(textProblem("subject", "Jetzt {prozent} % sparen")).toBeNull();
    expect(textProblem("subject", "Jetzt viel % sparen")).toMatch(/Prozente/);
    expect(textProblem("subject", "Nur 3,99 Euro")).toMatch(/Zahlen/);
    expect(textProblem("subject", "Bis zum zwölften – 90 % Rabatt")).toMatch(/Zahlen/);
    expect(textProblem("subject", "Ab {datum} günstiger")).toMatch(/Platzhalter/);
    expect(textProblem("mailText", "Mehr unter www.beispiel.de")).toMatch(/Link/);
    expect(textProblem("mailText", "Stärkt dein Immunsystem")).toMatch(/Gesundheitsversprechen/);
    expect(textProblem("subject", "")).toMatch(/fehlt/);
    expect(textProblem("bannerTitle", "x".repeat(61))).toMatch(/länger als 60/);
    expect(textProblem("subject", "{artikel} für {preis} statt {normalpreis}")).toBeNull();
  });

  it("füllt Platzhalter", () => {
    const filled = fillTexts(STANDARD_TEXTS, {
      artikel: "Butterkekse",
      prozent: "20",
      preis: "2,79 €",
      normalpreis: "3,49 €",
      mhd: "05.02.2027",
    });
    expect(filled.subject).toBe("Diese Woche günstiger: Butterkekse");
    expect(filled.mailText).toContain("für 2,79 € statt 3,49 €");
    expect(filled.mailText).toContain("05.02.2027");
  });
});

describe("Angebotsbanner", () => {
  const content = {
    productTitle: "Butterkekse",
    bannerTitle: "{artikel} jetzt günstiger",
    percent: 30,
    offerPrice: 244,
    listPrice: 349,
    bestBefore: "2027-02-05",
  };

  it("Texte mit Preis der Stufe, Grund und Alternativtext", () => {
    const lines = bannerLines(content);
    expect(lines.title).toBe("Butterkekse jetzt günstiger");
    expect(lines.badge).toBe("−30 %");
    expect(lines.price).toMatch(/^2,44\s€$/);
    expect(lines.note).toBe(
      "30 % günstiger, weil das MHD am 05.02.2027 abläuft – solange der Vorrat reicht",
    );
    // Alternativtext: Artikel, Preis, Prozent, MHD-Hinweis
    expect(lines.alt).toMatch(/^Butterkekse: 2,44\s€ statt 3,49\s€ \(−30 %\), 30 % günstiger/);
  });

  it("lange Titel kleiner, Schlüssel ändert sich mit Stufe und Vorlage", () => {
    expect(bannerTitleSize("Kurz", 80)).toBe(80);
    expect(bannerTitleSize("x".repeat(60), 80)).toBeLessThan(60);
    const colors = { brand: "#123456", surface: "#ffffff" };
    const a = bannerKey(content, "side", null, colors);
    expect(bannerKey({ ...content, percent: 50 }, "side", null, colors)).not.toBe(a);
    expect(bannerKey(content, "background", null, colors)).not.toBe(a);
    expect(bannerKey(content, "side", "tenants/x/bild", colors)).not.toBe(a);
    expect(bannerKey(content, "side", null, colors)).toBe(a);
  });

  it("Abdunklung reicht für weißen Text (≥ 4,5:1 auch über weißem Foto)", () => {
    // Weiß über Weiß mit Schwarz zu BANNER_SHADE abgedunkelt
    const gray = Math.round(255 * (1 - BANNER_SHADE));
    const lin = (c: number) => {
      const v = c / 255;
      return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
    };
    const ratio = 1.05 / (lin(gray) + 0.05);
    expect(ratio).toBeGreaterThanOrEqual(4.5);
  });
});

describe("Angebotsmail", () => {
  const source = {
    content: {
      productTitle: "Butter*kekse [neu](javascript:x)",
      bannerTitle: "{artikel} günstiger",
      percent: 30,
      offerPrice: 244,
      listPrice: 349,
      bestBefore: "2027-02-05",
    },
    texts: STANDARD_TEXTS,
    endsOn: "2027-01-19",
    unitPrice: "1,22 € / 100 g",
    productSlug: "butterkekse",
  };

  it("Preis der Stufe, Grundpreis, MHD, Ende, Vorrat, Knopf zum vorgewählten Angebot", () => {
    const mail = offerMailContent(source, "tenants/t/kampagnen/social.jpg");
    expect(mail.ctaHref).toBe("/produkt/butterkekse?angebot=1");
    expect(mail.ctaLabel).toBe("Zum Angebot");
    expect(mail.body).toMatch(/^!\[[^\]]*\]\(\/media\/tenants\/t\/kampagnen\/social\.jpg\)/);
    expect(mail.body).toMatch(
      /\*\*2,44\s€\*\* statt 3,49\s€ \(−30 %\) · Grundpreis 1,22 € \/ 100 g/,
    );
    expect(mail.body).toContain("Mindestens haltbar bis 05.02.2027.");
    expect(mail.body).toContain("Das Angebot gilt bis 19.01.2027, solange der Vorrat reicht.");
    expect(mail.subject.length).toBeGreaterThan(0);
  });

  it("Artikeldaten bringen keine eigene Auszeichnung oder Links in die Mail", () => {
    const mail = offerMailContent(source, null);
    expect(mail.body.startsWith("## ")).toBe(true);
    // Nur reiner Text: kein Link, kein Bild, kein Fett aus dem Artikelnamen
    expect(mail.body).not.toMatch(/\]\(/);
    expect(mail.body).not.toContain("[neu]");
    expect(mail.body).not.toMatch(/Butter\*kekse/);
  });
});

describe("Wochenlauf (Sprint 6)", () => {
  it("Zeitpunkt in Berlin auch über die Zeitumstellung", () => {
    // 2027-03-28 Sommerzeit (UTC+2), Woche davor Winterzeit (UTC+1)
    expect(berlinAt("2027-03-24", 4, 8).toISOString()).toBe("2027-03-25T07:00:00.000Z");
    expect(berlinAt("2027-03-31", 4, 8).toISOString()).toBe("2027-04-01T06:00:00.000Z");
    // Ende Oktober zurück auf Winterzeit
    expect(berlinAt("2027-10-25", 1, 10).toISOString()).toBe("2027-10-25T08:00:00.000Z");
    expect(berlinAt("2027-11-01", 1, 10).toISOString()).toBe("2027-11-01T09:00:00.000Z");
  });

  it("Wochenangebot endet am Tag vor dem nächsten Live-Tag", () => {
    // Live Donnerstag 07.01.2027 → letzter Tag Mittwoch 13.01.2027
    expect(weekOfferEnd("2027-01-06", { liveDay: 4 })).toBe("2027-01-13");
    expect(weekOfferEnd("2027-01-10", { liveDay: 4 })).toBe("2027-01-13");
  });

  it("Angebotsmail: Standard Do 10 Uhr, nach dem Live gehen", () => {
    expect(DEFAULT_MHD_WEEKLY).toMatchObject({ autoMail: true, mailDay: 4, mailHour: 10 });
    expect(configProblem({ ...DEFAULT_MHD_WEEKLY, mailDay: 4, mailHour: 7 })).toMatch(
      /nach dem Live gehen/,
    );
    expect(configProblem({ ...DEFAULT_MHD_WEEKLY, mailDay: 7, mailHour: 18 })).toBeNull();
  });

  const expected = {
    productSlug: "butterkekse",
    offerPrice: 279,
    percent: 20,
    bestBefore: "2027-02-12",
  };
  const productHtml = `<main><h1>Butterkekse</h1><fieldset class="space-y-2" data-angebot=""><legend>Ware</legend>
    <label><span>Normale Ware</span><span>3,49&nbsp;€</span></label>
    <label><span class="font-medium">Angebot −20 %</span><span class="block">Mindestens haltbar bis 12.02.2027 · noch 150 Stück</span><span>2,79\u00a0€</span></label>
    </fieldset><button type="button" data-wws="kaufen-knopf" class="x">In den Warenkorb</button></main>`;
  // Ohne normale Ware: Angebotspreis direkt mit Grund, keine Auswahl
  const onlyOffer = `<main><p class="text-2xl">2,79\u00a0€<s>3,49\u00a0€</s></p>
    <p>20 % günstiger, weil das MHD am 12.02.2027 abläuft</p>
    <button type="button" data-wws="kaufen-knopf" class="min-h-12 disabled:opacity-60">In den Warenkorb</button>
    <script>{"price":"2.99"}</script></main>`;
  const homeHtml = `<section data-angebotsbanner=""><a href="/s/demo/produkt/butterkekse?angebot=1">Zum Angebot</a></section>`;

  it("Shopseite: alles da → bestanden", () => {
    const items = evaluateShopCheck(
      { product: { status: 200, html: productHtml }, home: { status: 200, html: homeHtml } },
      expected,
    );
    expect(items.map((i) => [i.key, i.ok])).toEqual([
      ["page", true],
      ["price", true],
      ["note", true],
      ["buy", true],
      ["banner", true],
    ]);
  });

  it("Shopseite ohne normale Ware: Preis mit Grund statt Auswahl", () => {
    const items = evaluateShopCheck(
      { product: { status: 200, html: onlyOffer }, home: { status: 200, html: homeHtml } },
      expected,
    );
    expect(items.filter((i) => !i.ok)).toEqual([]);
  });

  it("Shopseite: falscher Preis, Knopf gesperrt, kein Banner, Seite weg", () => {
    const wrong = productHtml
      .replace("2,79\u00a0€", "2,99\u00a0€")
      .replace('data-wws="kaufen-knopf" class="x"', 'data-wws="kaufen-knopf" disabled=""');
    const items = evaluateShopCheck(
      { product: { status: 200, html: wrong }, home: { status: 200, html: "<main></main>" } },
      expected,
    );
    expect(items.filter((i) => !i.ok).map((i) => i.key)).toEqual(["price", "buy", "banner"]);
    const gone = evaluateShopCheck({ product: { status: 404, html: "" }, home: null }, expected);
    expect(gone.every((i) => !i.ok)).toBe(true);
    expect(gone[0]!.message).toMatch(/404/);
  });

  it("Ergebnis lesbar", () => {
    expect(formatRunResult({ sold: 12, revenue: 3348, rest: 38, unsubscribes: 1 })).toMatch(
      /^12 Stück verkauft, 33,48\s€ Umsatz, Rest 38 Stück, 1 Abmeldung$/,
    );
    expect(formatRunResult({ sold: 0, revenue: 0, rest: 5, unsubscribes: null })).toContain(
      "keine Angebotsmail",
    );
  });
});

describe("Termin von Hand (Sprint M16)", () => {
  // Mittwoch, 6. Januar 2027, 9 Uhr in Berlin (Winterzeit)
  const now = new Date("2027-01-06T08:00:00Z");
  const ok = {
    liveDay: "2027-01-08",
    liveHour: 10,
    endsOn: "2027-01-12",
    now,
    batchLastSaleDay: null,
  };

  it("Berliner Stunde in Sommer- und Winterzeit", () => {
    expect(berlinHour("2027-01-08", 10).toISOString()).toBe("2027-01-08T09:00:00.000Z");
    expect(berlinHour("2027-07-08", 10).toISOString()).toBe("2027-07-08T08:00:00.000Z");
  });

  it("prüft Start, Ende, Länge und den letzten Verkaufstag der Charge", () => {
    expect(scheduleProblem(ok)).toBeNull();
    // Heute in der laufenden Stunde geht noch
    expect(scheduleProblem({ ...ok, liveDay: "2027-01-06", liveHour: 9 })).toBeNull();
    expect(scheduleProblem({ ...ok, liveDay: "2027-01-06", liveHour: 7 })).toBe(
      "Der Start liegt in der Vergangenheit.",
    );
    expect(scheduleProblem({ ...ok, liveDay: "2027-03-01", endsOn: "2027-03-02" })).toBe(
      "Höchstens 6 Wochen im Voraus.",
    );
    expect(scheduleProblem({ ...ok, endsOn: "2027-01-07" })).toBe("Das Ende liegt vor dem Start.");
    expect(scheduleProblem({ ...ok, endsOn: "2027-02-05" })).toBe(
      "Ein Angebot läuft höchstens 4 Wochen.",
    );
    expect(scheduleProblem({ ...ok, batchLastSaleDay: "2027-01-10" })).toBe(
      "Länger geht es nicht: Der letzte Verkaufstag der Charge ist der 10.01.2027.",
    );
    expect(scheduleProblem({ ...ok, liveHour: 24 })).toBe("Uhrzeit: volle Stunde von 0 bis 23.");
    expect(scheduleProblem({ ...ok, endsOn: "12.01.2027" })).toBe(
      "Bitte Start und Ende als Datum angeben.",
    );
  });

  it("Mail im selben Abstand zum Start wie im Wochenplan, nie davor", () => {
    const liveAt = berlinHour("2027-01-08", 10);
    expect(scheduledMailAt(liveAt, DEFAULT_MHD_WEEKLY).toISOString()).toBe(
      "2027-01-08T11:00:00.000Z",
    );
    expect(
      scheduledMailAt(liveAt, { ...DEFAULT_MHD_WEEKLY, mailDay: 4, mailHour: 8 }).toISOString(),
    ).toBe(liveAt.toISOString());
  });
});
