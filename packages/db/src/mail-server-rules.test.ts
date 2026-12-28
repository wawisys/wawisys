import { describe, expect, it } from "vitest";
import {
  allowedRecipient,
  evaluateDkim,
  evaluateDmarc,
  evaluateSpf,
  isPrivateAddress,
  mailDomain,
  mailServerProblem,
  type MailServerInput,
} from "./mail-server-rules.js";

const input: MailServerInput = {
  host: "smtp.ionos.de",
  port: 587,
  username: "angebote@deinshop.de",
  fromName: "Deinshop",
  fromAddress: "angebote@deinshop.de",
  dkimSelector: "s1",
  perHour: 200,
};

describe("Eigener Mailserver – Eingaben", () => {
  it("nimmt einen üblichen Zugang an", () => {
    expect(mailServerProblem(input, true)).toBeNull();
    expect(mailDomain(" Angebote@DeinShop.de ")).toBe("deinshop.de");
    expect(mailDomain("kein-at")).toBeNull();
  });

  it("localhost und freie Ports nur außerhalb der Produktion", () => {
    const local = { ...input, host: "localhost", port: 1025 };
    expect(mailServerProblem(local, false)).toBeNull();
    expect(mailServerProblem(local, true)).toMatch(/Hostnamen/);
    expect(mailServerProblem({ ...input, port: 1025 }, true)).toMatch(/Port: erlaubt/);
  });

  it("lehnt Kopfzeilen-Tricks und Grenzen ab", () => {
    expect(mailServerProblem({ ...input, fromName: "Shop\r\nBcc: x@y.de" }, true)).toMatch(
      /Zeilenumbruch/,
    );
    expect(mailServerProblem({ ...input, fromAddress: "nix" }, true)).toMatch(/Absenderadresse/);
    expect(mailServerProblem({ ...input, perHour: 0 }, true)).toMatch(/je Stunde/);
    expect(mailServerProblem({ ...input, dkimSelector: "a b" }, true)).toMatch(/DKIM/);
  });

  it("erkennt interne Adressen (kein Verbinden dorthin im Betrieb)", () => {
    for (const ip of [
      "127.0.0.1",
      "10.1.2.3",
      "172.20.0.5",
      "192.168.1.1",
      "169.254.169.254",
      "100.64.0.1",
      "0.0.0.0",
      "::1",
      "fd00::1",
      "fe80::1",
      "::ffff:10.0.0.1",
    ])
      expect(isPrivateAddress(ip), ip).toBe(true);
    for (const ip of ["212.227.15.183", "2a01:238:20a:202::1", "8.8.8.8"])
      expect(isPrivateAddress(ip), ip).toBe(false);
  });
});

describe("Eigener Mailserver – DNS", () => {
  it("SPF: genau ein Eintrag", () => {
    expect(evaluateSpf("deinshop.de", [["v=spf1 include:_spf-eu.ionos.com ~all"]]).ok).toBe(true);
    expect(evaluateSpf("deinshop.de", [["google-site-verification=x"]]).ok).toBe(false);
    expect(evaluateSpf("deinshop.de", [["v=spf1 -all"], ["v=spf1 mx -all"]]).message).toMatch(
      /Mehrere/,
    );
  });

  it("DKIM: Schlüssel vorhanden, auch in Stücken; leerer Schlüssel = zurückgezogen", () => {
    expect(evaluateDkim("deinshop.de", "s1", [["v=DKIM1; k=rsa; p=MIIB", "IjANBgkq"]]).ok).toBe(
      true,
    );
    expect(evaluateDkim("deinshop.de", "s1", [["v=DKIM1; p="]]).message).toMatch(/zurückgezogen/);
    expect(evaluateDkim("deinshop.de", "s1", []).ok).toBe(false);
  });

  it("DMARC: Eintrag nötig, Regel wird genannt", () => {
    expect(evaluateDmarc("deinshop.de", [["v=DMARC1; p=none"]]).message).toMatch(/p=none/);
    expect(evaluateDmarc("deinshop.de", [["v=DMARC1; p=reject; rua=mailto:x@y.de"]]).ok).toBe(true);
    expect(evaluateDmarc("deinshop.de", [["v=spf1 -all"]]).ok).toBe(false);
  });
});

describe("Testadressen außerhalb der Produktion", () => {
  it("ohne Liste niemand, im Betrieb alle", () => {
    expect(allowedRecipient("kunde@example.com", [], false)).toBe(false);
    expect(allowedRecipient("echte@gmail.com", [], false)).toBe(false);
    expect(allowedRecipient("echte@gmail.com", [], true)).toBe(true);
  });

  it("Liste mit Adressen und @domain", () => {
    const list = ["len@deinshop.de", "@team.de"];
    expect(allowedRecipient("Len@Deinshop.de", list, false)).toBe(true);
    expect(allowedRecipient("a@team.de", list, false)).toBe(true);
    expect(allowedRecipient("a@example.com", list, false)).toBe(false);
  });
});
