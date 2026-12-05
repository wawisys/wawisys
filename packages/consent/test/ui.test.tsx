import { act, fireEvent, render, screen } from "@testing-library/react";
import { ConsentProvider, ConsentSettingsLink, ConsentUI } from "../src/react";
import { defaultConsentConfig, toPublicConfig } from "../src/schema";

const pub = toPublicConfig(defaultConsentConfig());

function setup() {
  return render(
    <ConsentProvider config={pub} logUrl={null}>
      <ConsentUI shopName="Testshop" />
      <footer>
        <ConsentSettingsLink>Datenschutz-Einstellungen</ConsentSettingsLink>
      </footer>
    </ConsentProvider>,
  );
}

beforeEach(() => {
  document.cookie = "wws_consent=; Max-Age=0; Path=/";
});

describe("ConsentUI", () => {
  it("zeigt die Leiste beim ersten Besuch mit gleichwertigen Buttons", () => {
    setup();
    expect(screen.getByRole("region")).toBeTruthy();
    const reject = screen.getByRole("button", { name: "Optionale Cookies deaktivieren" });
    const accept = screen.getByRole("button", { name: "Alle Cookies akzeptieren" });
    expect(reject.className).toBe(accept.className);
  });

  it("Ablehnen speichert nur notwendige und blendet die Leiste aus", () => {
    setup();
    fireEvent.click(screen.getByRole("button", { name: "Optionale Cookies deaktivieren" }));
    expect(screen.queryByRole("region")).toBeNull();
    expect(decodeURIComponent(document.cookie)).toContain('"necessary":true,"statistics":false');
    expect(screen.getByRole("button", { name: "Cookie-Einstellungen" })).toBeTruthy(); // schwebender Button
  });

  it("Präferenz-Center: Reiter, Schalter, Auswahl speichern", async () => {
    setup();
    fireEvent.click(screen.getByRole("button", { name: "Cookie-Einstellungen" }));
    const dialog = screen.getByRole("dialog");
    expect(dialog).toBeTruthy();
    expect(screen.getAllByRole("tab")).toHaveLength(5);

    fireEvent.click(screen.getByRole("tab", { name: "Unbedingt notwendige Cookies" }));
    expect(screen.getByText("Immer aktiv")).toBeTruthy();

    fireEvent.click(screen.getByRole("tab", { name: "Analyse-Cookies" }));
    const sw = screen.getByRole("switch");
    expect(screen.getByText("Inaktiv")).toBeTruthy();
    fireEvent.click(sw);
    expect(screen.getByText("Aktiv")).toBeTruthy();

    // Tastatur-Navigation
    fireEvent.keyDown(screen.getByRole("tab", { name: "Analyse-Cookies" }), { key: "ArrowDown" });
    expect(
      screen
        .getByRole("tab", { name: "Funktions- oder Anpassungs-Cookies" })
        .getAttribute("aria-selected"),
    ).toBe("true");

    fireEvent.click(screen.getByRole("button", { name: "Meine Auswahl bestätigen" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(decodeURIComponent(document.cookie)).toContain(
      '"statistics":true,"preferences":false,"marketing":false',
    );
  });

  it("ESC schließt das Center und zeigt ohne Entscheidung wieder die Leiste", () => {
    setup();
    fireEvent.click(screen.getByRole("button", { name: "Cookie-Einstellungen" }));
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByRole("region")).toBeTruthy();
  });

  it("Footer-Link öffnet das Center nach erfolgter Auswahl", async () => {
    setup();
    fireEvent.click(screen.getByRole("button", { name: "Alle Cookies akzeptieren" }));
    await act(async () => {
      fireEvent.click(screen.getByText("Datenschutz-Einstellungen"));
    });
    expect(screen.getByRole("dialog")).toBeTruthy();
    fireEvent.click(screen.getByRole("tab", { name: "Verhaltensbasierte Werbe-Cookies" }));
    expect((screen.getByRole("switch") as HTMLInputElement).checked).toBe(true);
  });
});
