import { crc32, deflateSync, inflateSync } from "node:zlib";
import { expect, type BrowserContext, type Page, type TestInfo } from "@playwright/test";
import { E2E_PRODUCT, MAILPIT, SHOP } from "./constants";

/* Bausteine für die Abnahmen: Navigation in der Verwaltung, Kauf im Demo-Shop, Mails, PDFs. */

/** Kurzer, je Lauf und Projekt eindeutiger Zusatz für Namen und Codes (nur A–Z und 0–9) */
export function unique(info: TestInfo): string {
  const project = info.project.name === "mobil" ? "M" : "D";
  return `${project}${Date.now().toString(36).toUpperCase().slice(-6)}`;
}

/**
 * Fremde Hosts nie echt ansprechen: alles außer localhost beantwortet der Test selbst
 * (Mollie, PayPal, DHL, Schriften, Tracking …). Gibt die abgefangenen Adressen zurück.
 */
export async function blockForeignHosts(context: BrowserContext): Promise<string[]> {
  const seen: string[] = [];
  await context.route(/^https?:\/\/(?!localhost[:/])/, async (route) => {
    seen.push(route.request().url());
    await route.fulfill({ status: 204, body: "" });
  });
  return seen;
}

/** Bereich der Verwaltung öffnen – am Rechner über die Seitenleiste, auf dem Handy über Leiste und Reiter */
export async function openSection(
  page: Page,
  label:
    "Lager" | "Bewertungen" | "Rabattcodes" | "Abos" | "Kunden" | "Bestellungen" | "Einstellungen",
): Promise<void> {
  if (!page.url().startsWith("http://localhost:3100")) await page.goto("/");
  const nav = page.getByRole("navigation", { name: "Hauptnavigation" }).filter({ visible: true });
  const parent: Record<string, string> = {
    Lager: "Artikel",
    Bewertungen: "Kunden",
    Rabattcodes: "Kunden",
    Abos: "Bestellungen",
  };
  const direct = nav.getByRole("link", { name: label, exact: true });
  if (await direct.isVisible()) {
    await direct.click();
  } else {
    await nav.getByRole("link", { name: parent[label]!, exact: true }).click();
    const tabs = page.getByRole("navigation", { name: /Bereich|Abos/ }).filter({ visible: true });
    await tabs.getByRole("link", { name: label, exact: true }).click();
  }
  await expect(page.getByRole("heading", { level: 1, name: label })).toBeVisible();
}

/** Bestätigungsdialog (window.confirm) der nächsten Aktion annehmen */
export function acceptNextDialog(page: Page): void {
  page.once("dialog", (dialog) => void dialog.accept());
}

/** Testartikel in den Warenkorb legen; der Korb öffnet sich als Dialog */
export async function addTestProductToCart(page: Page, slug: string = E2E_PRODUCT.slug) {
  await page.goto(`${SHOP}/produkt/${slug}`);
  await page.getByRole("button", { name: "In den Warenkorb" }).click();
  const cart = page.getByRole("dialog", { name: "Warenkorb" });
  await expect(cart).toBeVisible();
  return cart;
}

export interface Buyer {
  email: string;
  name: string;
}

export function buyer(suffix: string): Buyer {
  return { email: `e2e-${suffix.toLowerCase()}@wawisys.test`, name: `E2E Kundin ${suffix}` };
}

/**
 * Kasse ausfüllen und mit Vorkasse bestellen (geht ohne Fremddienst). Gibt die Bestellnummer
 * zurück; die Seite steht danach auf der Statusseite der Bestellung.
 */
export async function checkout(
  page: Page,
  who: Buyer,
  options: { reviewConsent?: boolean; submit?: RegExp } = {},
): Promise<number> {
  if (!page.url().endsWith("/kasse")) await page.goto(`${SHOP}/kasse`);
  await expect(page.getByRole("heading", { level: 1, name: "Kasse" })).toBeVisible();
  await page.getByLabel("E-Mail", { exact: true }).fill(who.email);
  await page.getByLabel("Vor- und Nachname").fill(who.name);
  await page.getByLabel("Straße und Hausnummer").fill("Teststraße 1");
  await page.getByLabel("PLZ").fill("20095");
  await page.getByLabel("Ort").fill("Hamburg");
  await page.getByRole("radio", { name: /Vorkasse per Überweisung/ }).check();
  if (options.reviewConsent)
    await page.getByRole("checkbox", { name: /um eine Bewertung gebeten/ }).check();
  await page.getByRole("button", { name: options.submit ?? /^Zahlungspflichtig/ }).click();
  await page.waitForURL(/\/bestellung\/[A-Za-z0-9_-]{20,}/);
  const number = await page
    .getByText(/^Bestellnummer/)
    .locator("strong")
    .innerText();
  return Number(number);
}

/** Bestellung in der Verwaltung öffnen (Liste → Nummer) */
export async function openOrder(page: Page, number: number): Promise<void> {
  await page.goto("/bestellungen");
  await page
    .getByRole("link", { name: new RegExp(`^${number}\\b`) })
    .filter({ visible: true })
    .first()
    .click();
  await expect(
    page.getByRole("heading", { level: 1, name: new RegExp(`${number}`) }),
  ).toBeVisible();
}

// ------------------------------------------------------------------------- Mails (Mailpit)

interface MailSummary {
  ID: string;
  Subject: string;
  To: { Address: string }[];
}

/** Auf eine Mail an `to` warten (neueste zuerst); optional mit passendem Betreff */
export async function waitForMail(
  to: string,
  subject?: RegExp,
): Promise<{ subject: string; html: string; text: string }> {
  let found: MailSummary | undefined;
  await expect
    .poll(
      async () => {
        const response = await fetch(
          `${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:"${to}"`)}&limit=50`,
        );
        if (!response.ok) return false;
        const { messages } = (await response.json()) as { messages: MailSummary[] };
        found = messages.find((m) => !subject || subject.test(m.Subject));
        return Boolean(found);
      },
      { message: `Mail an ${to}${subject ? ` (${subject})` : ""}`, timeout: 30_000 },
    )
    .toBe(true);
  const message = (await (await fetch(`${MAILPIT}/api/v1/message/${found!.ID}`)).json()) as {
    Subject: string;
    HTML: string;
    Text: string;
  };
  return { subject: message.Subject, html: message.HTML, text: message.Text };
}

/** Ersten Link aus einer Mail, der zum Muster passt */
export function linkFrom(mail: { html: string; text: string }, pattern: RegExp): string {
  const links = [...`${mail.html} ${mail.text}`.matchAll(/https?:\/\/[^\s"'<>)]+/g)].map((m) =>
    m[0].replaceAll("&amp;", "&"),
  );
  const link = links.find((l) => pattern.test(l));
  if (!link) throw new Error(`Kein Link ${pattern} in der Mail`);
  return link;
}

// ------------------------------------------------------------------------- PDF

/**
 * Text einer mit pdf-lib erzeugten PDF (Standardschriften, WinAnsi): Inhalts-Streams entpacken
 * und die Hex-Strings der Text-Operatoren lesen. Reicht, um Beträge und Zeilen zu prüfen.
 */
export function pdfText(pdf: Buffer): string {
  const raw = pdf.toString("latin1");
  const parts: string[] = [];
  for (const match of raw.matchAll(/stream\r?\n([\s\S]*?)\r?\nendstream/g)) {
    let content = match[1]!;
    try {
      content = inflateSync(Buffer.from(content, "latin1")).toString("latin1");
    } catch {
      // nicht gepackt
    }
    for (const hex of content.matchAll(/<([0-9A-Fa-f]+)>\s*Tj/g))
      parts.push(Buffer.from(hex[1]!, "hex").toString("latin1"));
    for (const plain of content.matchAll(/\(((?:[^()\\]|\\.)*)\)\s*Tj/g)) parts.push(plain[1]!);
  }
  // WinAnsi: 0x80 ist das Euro-Zeichen, 0x96 der Halbgeviertstrich
  return parts.join("\n").replaceAll("\x80", "€").replaceAll("\x96", "–");
}

/** Kleines, gültiges PNG (einfarbig) für Foto-Uploads */
export function testPng(size = 64): Buffer {
  const chunk = (type: string, data: Buffer) => {
    const body = Buffer.concat([Buffer.from(type, "latin1"), data]);
    const length = Buffer.alloc(4);
    length.writeUInt32BE(data.length);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(body));
    return Buffer.concat([length, body, crc]);
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0);
  header.writeUInt32BE(size, 4);
  header[8] = 8; // 8 Bit je Kanal
  header[9] = 2; // RGB
  const row = Buffer.concat([Buffer.from([0]), Buffer.alloc(size * 3, 0x5a)]);
  const pixels = Buffer.concat(Array.from({ length: size }, () => row));
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", header),
    chunk("IDAT", deflateSync(pixels)),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}
