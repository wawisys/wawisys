import { parseContent, safeHref, type ContentBlock, type Inline } from "@wawisys/db/content";
import { escapeHtml } from "./mail";

/*
 * Newsletter-Mail (W4, Schritt 2) aus dem Textformat der Inhaltsseiten. Reine Funktion: Vorschau
 * im Admin, Testmail und Versand nutzen dieselbe Darstellung. Eigene Pfade werden zu vollen
 * Adressen des Shops; Videos und Karten fallen weg (Mailprogramme spielen sie nicht ab).
 * E-Mail-Clients kennen keine CSS-Variablen – die Farben entsprechen @wawisys/ui/styles.css.
 */

export interface NewsletterMailInput {
  shop: { name: string; url: string };
  company: {
    legalName: string;
    street: string | null;
    postalCode: string | null;
    city: string | null;
    email: string | null;
  } | null;
  campaign: { subject: string; preheader: string; body: string; ctaLabel: string; ctaHref: string };
  /** Abmelde-Link des Empfängers; null in Vorschau und Testmail */
  unsubscribeUrl: string | null;
}

export interface NewsletterMail {
  subject: string;
  html: string;
  text: string;
}

/** Eigener Pfad → volle Adresse im Shop; http(s) und mailto bleiben; sonst null */
export function absoluteHref(href: string, shopUrl: string): string | null {
  const safe = safeHref(href);
  if (!safe) return null;
  return safe.startsWith("/") ? `${shopUrl.replace(/\/$/, "")}${safe}` : safe;
}

/** Bilder liegen unter /media auf dem Host des Shops (nicht unter dem Pfad /s/<slug>) */
const imageUrl = (src: string, shopUrl: string) => `${new URL(shopUrl).origin}${src}`;

/* eslint-disable no-restricted-syntax */
const LINK = "color:#0f8a5f;text-decoration:underline";

function inlineHtml(parts: Inline[], shopUrl: string): string {
  return parts
    .map((p) => {
      if (p.type === "bold") return `<strong>${escapeHtml(p.text)}</strong>`;
      if (p.type === "link") {
        const href = absoluteHref(p.href, shopUrl);
        return href
          ? `<a href="${escapeHtml(href)}" style="${LINK}">${escapeHtml(p.text)}</a>`
          : escapeHtml(p.text);
      }
      return escapeHtml(p.text);
    })
    .join("");
}

function inlineText(parts: Inline[], shopUrl: string): string {
  return parts
    .map((p) => {
      if (p.type === "link") {
        const href = absoluteHref(p.href, shopUrl);
        return href ? `${p.text} (${href})` : p.text;
      }
      return p.text;
    })
    .join("");
}

function blockHtml(b: ContentBlock, shopUrl: string): string {
  switch (b.type) {
    case "h2":
      return `<h2 style="margin:24px 0 12px;font-size:20px;line-height:1.3">${escapeHtml(b.text)}</h2>`;
    case "h3":
      return `<h3 style="margin:20px 0 8px;font-size:17px;line-height:1.3">${escapeHtml(b.text)}</h3>`;
    case "p":
      return `<p style="margin:0 0 16px;line-height:1.55">${b.lines.map((l) => inlineHtml(l, shopUrl)).join("<br>")}</p>`;
    case "ul":
    case "ol":
      return `<${b.type} style="margin:0 0 16px;padding-left:24px;line-height:1.55">${b.items
        .map((i) => `<li style="margin:0 0 4px">${inlineHtml(i, shopUrl)}</li>`)
        .join("")}</${b.type}>`;
    case "img":
      return `<p style="margin:0 0 16px"><img src="${escapeHtml(imageUrl(b.src, shopUrl))}" alt="${escapeHtml(b.alt)}" width="456" style="display:block;width:100%;max-width:456px;height:auto;border-radius:12px"></p>`;
    default:
      return "";
  }
}

function blockText(b: ContentBlock, shopUrl: string): string {
  switch (b.type) {
    case "h2":
    case "h3":
      return b.text.toUpperCase();
    case "p":
      return b.lines.map((l) => inlineText(l, shopUrl)).join("\n");
    case "ul":
      return b.items.map((i) => `- ${inlineText(i, shopUrl)}`).join("\n");
    case "ol":
      return b.items.map((i, n) => `${n + 1}. ${inlineText(i, shopUrl)}`).join("\n");
    case "img":
      return b.alt ? `[Bild: ${b.alt}]` : "";
    default:
      return "";
  }
}

/** Anbieterangaben für den Fuß: Name, Anschrift, E-Mail */
function imprint(input: NewsletterMailInput): string[] {
  const c = input.company;
  if (!c) return [input.shop.name];
  return [
    c.legalName,
    c.street ?? "",
    [c.postalCode, c.city].filter(Boolean).join(" "),
    c.email ?? "",
  ].filter((l) => l.trim());
}

export function renderNewsletterMail(input: NewsletterMailInput): NewsletterMail {
  const { shop, campaign } = input;
  const blocks = parseContent(campaign.body);
  const cta =
    campaign.ctaLabel.trim() && campaign.ctaHref.trim()
      ? absoluteHref(campaign.ctaHref, shop.url)
      : null;
  const reason = `Du bekommst diese Mail, weil du dich für den Newsletter von ${shop.name} angemeldet hast.`;
  const unsubscribe = input.unsubscribeUrl ?? `${shop.url}/newsletter/abmelden/…`;
  const lines = imprint(input);

  const html = `<!doctype html>
<html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(campaign.subject)}</title></head>
<body style="margin:0;padding:24px 12px;background:#f7f8fa;font-family:system-ui,sans-serif;color:#1f2430">
${campaign.preheader ? `<div style="display:none;max-height:0;overflow:hidden;opacity:0">${escapeHtml(campaign.preheader)}</div>` : ""}
<div style="max-width:520px;margin:0 auto;background:#fff;border-radius:16px;padding:32px">
<p style="margin:0 0 20px;font-size:14px;font-weight:600;color:#6b7280">${escapeHtml(shop.name)}</p>
${blocks.map((b) => blockHtml(b, shop.url)).join("\n")}
${cta ? `<p style="margin:8px 0 0"><a href="${escapeHtml(cta)}" style="display:inline-block;background:#0f8a5f;color:#fff;text-decoration:none;padding:12px 20px;border-radius:10px;font-weight:600">${escapeHtml(campaign.ctaLabel)}</a></p>` : ""}
</div>
<div style="max-width:520px;margin:16px auto 0;padding:0 8px;font-size:12px;line-height:1.5;color:#6b7280">
<p style="margin:0 0 8px">${escapeHtml(reason)} <a href="${escapeHtml(unsubscribe)}" style="color:#6b7280;text-decoration:underline">Vom Newsletter abmelden</a></p>
<p style="margin:0">${lines.map(escapeHtml).join("<br>")}</p>
</div></body></html>`;

  const text = [
    shop.name,
    "",
    ...blocks
      .map((b) => blockText(b, shop.url))
      .filter(Boolean)
      .flatMap((t) => [t, ""]),
    ...(cta ? [`${campaign.ctaLabel}: ${cta}`, ""] : []),
    "--",
    reason,
    `Abmelden: ${unsubscribe}`,
    "",
    ...lines,
  ].join("\n");

  return { subject: campaign.subject, html, text };
}
/* eslint-enable no-restricted-syntax */
