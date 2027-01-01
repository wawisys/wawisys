import { readFile } from "node:fs/promises";
import path from "node:path";
import {
  cancelDeadline,
  CARRIERS,
  DUNNING_MAIL,
  finishJob,
  getCreditNote,
  getReminderSettings,
  listReturns,
  REFUND_MAIL,
  refundSentence,
  PAYMENT_CANCELLED_MAIL,
  PAYMENT_REMINDER_MAIL,
  getLegalPages,
  describeSchedule,
  getOrderMailContext,
  subscriptionFacts,
  trackingUrl,
  WARRANTY_URL,
  withTenant,
  type ClaimedJob,
  CONTACT_MAIL,
  NEWSLETTER_MAIL_JOB_TEMPLATE,
  PARTIAL_SHIPPED_MAIL,
} from "@wawisys/db";
import { formatPrice } from "@wawisys/db/catalog";
import { db } from "../db";
import { dunningPdf } from "../dunning";
import { dunningParagraphs } from "../dunning-pdf";
import { invoicePdf } from "../invoices";
import { packingPdf } from "../packing";
import { env } from "../env";
import { escapeHtml, sendMail } from "../mail";
import { shopUrl } from "../urls";
import { isAccountMail, sendAccountMail } from "./account-mail";
import { sendCancellationMail } from "./cancellation-mail";
import { sendNewsletterMail } from "./newsletter-mail";
import { sendContactMail } from "./contact-mail";
import { sendQuestionMail } from "./question-mail";
import { sendRestockMail } from "./restock-mail";
import { isRecallMail, sendRecallMail } from "./recall-mail";
import { sendReviewMail } from "./review-mail";
import { isSubscriptionMail, sendSubscriptionMail } from "./subscription-mail";
import { sendWithdrawalMail } from "./withdrawal-mail";

/*
 * Mails zur Bestellung: Bestätigung an den Kunden (mit Bankverbindung bei Vorkasse) und Hinweis an
 * den Händler. Die ausführliche Fassung mit Rechnung folgt in Sprint C5.
 */

type Context = NonNullable<Awaited<ReturnType<typeof getOrderMailContext>>>;

export function formatIban(iban: string) {
  return iban
    .replace(/\s+/g, "")
    .replace(/(.{4})/g, "$1 ")
    .trim();
}

/** Zeilen als [Beschriftung, Wert]; daraus entstehen Text- und HTML-Fassung */
function orderLines({ order }: Context): [string, string][] {
  return [
    ...order.items.map((i): [string, string] => [
      `${i.quantity} × ${i.title}${i.label ? ` (${i.label})` : ""}${
        i.subscriptionTerms ? `, im Abo ${describeSchedule(i.subscriptionTerms)}` : ""
      }`,
      formatPrice(i.lineTotal),
    ]),
    // Rabattcode (P2)
    ...(order.discount > 0
      ? [[`Rabatt (${order.discountCode})`, formatPrice(-order.discount)] as [string, string]]
      : []),
    // Ohne Paket (S8) keine Versandzeile
    ...(order.ships
      ? [
          [
            "Versand",
            order.shippingCost > 0
              ? formatPrice(order.shippingCost)
              : order.discountCode && order.discount === 0
                ? `kostenlos (${order.discountCode})`
                : "kostenlos",
          ] as [string, string],
        ]
      : []),
    ["Gesamt", formatPrice(order.total)],
  ];
}

export function render(
  heading: string,
  paragraphs: string[],
  lines: [string, string][],
  link?: { label: string; url: string },
  /** Lange Texte unter der Mail, z. B. AGB und Widerrufsbelehrung (Vertragsbestätigung) */
  appendix: { title: string; text: string }[] = [],
) {
  const rows = lines
    .map(
      ([l, v]) =>
        `<tr><td style="padding:4px 0">${escapeHtml(l)}</td><td style="padding:4px 0;text-align:right;white-space:nowrap">${escapeHtml(v)}</td></tr>`,
    )
    .join("");
  // E-Mail-Clients kennen keine CSS-Variablen; die Farben entsprechen @wawisys/ui/styles.css.
  /* eslint-disable no-restricted-syntax */
  const html = `<!doctype html>
<html lang="de"><body style="margin:0;padding:24px;background:#f7f8fa;font-family:system-ui,sans-serif;color:#1f2430">
<div style="max-width:520px;margin:0 auto;background:#fff;border-radius:16px;padding:32px">
<h1 style="margin:0 0 16px;font-size:20px">${escapeHtml(heading)}</h1>
${paragraphs.map((p) => `<p style="margin:0 0 16px;line-height:1.5;white-space:pre-line">${escapeHtml(p)}</p>`).join("\n")}
<table style="width:100%;border-collapse:collapse;font-size:14px;margin:8px 0 24px">${rows}</table>
${link ? `<p style="margin:0"><a href="${escapeHtml(link.url)}" style="display:inline-block;background:#0f8a5f;color:#fff;text-decoration:none;padding:12px 20px;border-radius:10px;font-weight:600">${escapeHtml(link.label)}</a></p>` : ""}
${appendix.map((a) => `<h2 style="margin:32px 0 8px;font-size:16px">${escapeHtml(a.title)}</h2><div style="font-size:13px;line-height:1.5;color:#4b5563;white-space:pre-line">${escapeHtml(a.text)}</div>`).join("\n")}
</div></body></html>`;
  /* eslint-enable no-restricted-syntax */
  const text = [
    heading,
    ...paragraphs,
    lines.map(([l, v]) => `${l}: ${v}`).join("\n"),
    link ? `${link.label}: ${link.url}` : "",
    ...appendix.map((a) => `${a.title.toUpperCase()}\n\n${a.text}`),
  ]
    .filter(Boolean)
    .join("\n\n");
  return { html, text };
}

/**
 * Abo-Bedingungen als Absätze (Vertragsbestätigung, § 312f BGB): je Abo Nummer, Preise je
 * Lieferung, Laufzeit, Kündigung – und der Weg zum Kündigungsbutton (§ 312k BGB)
 */
function subscriptionParagraphs({ subscriptions, shop }: Context): string[] {
  if (subscriptions.length === 0) return [];
  return [
    ...subscriptions.map((sub) =>
      [
        `Dein Abo „${sub.name}“${sub.contractNumber ? ` (Abo ${sub.contractNumber})` : ""}: ${sub.lines
          .map((l) => `${l.quantity} × ${l.title}`)
          .join(", ")}`,
        ...subscriptionFacts(sub.terms, sub.lines, sub.startedAt).map((f) => `– ${f}`),
      ].join("\n"),
    ),
    `Dein Abo verwalten – pausieren, Lieferung überspringen, Termin verschieben – kannst du unter ${shopUrl(shop.slug)}/abo („Mein Abo“ unten im Shop). Kündigen geht jederzeit auch ohne Anmeldung unter ${shopUrl(shop.slug)}/kuendigen („Verträge hier kündigen“).`,
  ];
}

/** Bankverbindung für Vorkasse als ein Absatz; null ohne IBAN */
function bankDetails({ order, company }: Context): string | null {
  if (!company?.iban) return null;
  return [
    `Bitte überweise ${formatPrice(order.total)} an:`,
    `Empfänger: ${company.bankAccountHolder || company.legalName}`,
    `IBAN: ${formatIban(company.iban)}`,
    company.bic ? `BIC: ${company.bic}` : null,
    `Verwendungszweck: Bestellung ${order.number}`,
  ]
    .filter(Boolean)
    .join("\n");
}

/**
 * EU-Mitteilung zur gesetzlichen Gewährleistung, unverändert von der EU-Kommission. Fehlt die
 * Datei, geht die Bestätigung trotzdem raus – ohne sie wüsste der Kunde nicht, wohin er zahlt.
 */
async function warrantyNotice(): Promise<MailAttachment | null> {
  try {
    return {
      filename: "Gesetzliche-Gewaehrleistung.pdf",
      content: await readFile(
        path.join(process.cwd(), "assets", "recht", "gesetzliche-gewaehrleistung.pdf"),
      ),
      contentType: "application/pdf",
    };
  } catch (error) {
    console.error("[mail] EU-Mitteilung zur Gewährleistung fehlt:", error);
    return null;
  }
}

async function confirmation(ctx: Context, tenantId: string) {
  const { order, shop, company } = ctx;
  const legal = await withTenant(db, tenantId, (tx) => getLegalPages(tx));
  const statusUrl = `${shopUrl(shop.slug)}/bestellung/${order.statusToken}`;
  const paragraphs = [
    `Danke für deine Bestellung ${order.number} bei ${shop.name}! Hier ist die Übersicht.`,
  ];
  if (order.test)
    paragraphs.unshift(
      "Testbestellung – der Shop ist noch nicht geöffnet. Es wird nichts versendet und nichts berechnet.",
    );
  if (order.paymentProvider === "prepayment" && company?.iban) {
    paragraphs.push(
      bankDetails(ctx)!,
      ctx.subscriptions.length > 0
        ? "Wir versenden, sobald die Zahlung eingegangen ist – damit startet auch dein Abo."
        : "Wir versenden, sobald die Zahlung eingegangen ist.",
    );
  }
  if (order.paymentProvider === "invoice" && !order.paidAt) {
    const days = order.paymentTermDays ?? 0;
    paragraphs.push(
      days > 0
        ? `Du kaufst auf Rechnung: Die Rechnung kommt mit der Lieferung und ist innerhalb von ${days} Tagen zahlbar.`
        : "Du kaufst auf Rechnung: Die Rechnung kommt mit der Lieferung und ist sofort zahlbar.",
    );
  }
  paragraphs.push(...subscriptionParagraphs(ctx));
  // Digitale Inhalte (S8): Bestätigung der Zustimmung auf dauerhaftem Datenträger (§ 312f Abs. 3 BGB)
  if (order.digitalConsentAt)
    paragraphs.push(
      "Du hast zugestimmt, die Downloads sofort nach der Zahlung zu erhalten, und bestätigt, dass dein Widerrufsrecht für diese digitalen Inhalte damit vorzeitig erlischt. Die Downloads findest du nach der Zahlung über „Bestellung ansehen“.",
    );
  // Nur bei Waren, nicht bei reinen Mitgliedschaften und Downloads
  const notice = order.ships ? await warrantyNotice() : null;
  if (order.ships)
    paragraphs.push(
      `Deine gesetzlichen Gewährleistungsrechte${notice ? " stehen im Anhang, mehr dazu" : " findest du"} unter ${WARRANTY_URL}.`,
    );
  await sendMail({
    to: order.email,
    fromName: shop.name,
    replyTo: company?.email ?? undefined,
    attachments: notice ? [notice] : undefined,
    subject: `${order.test ? "[Test] " : ""}Deine Bestellung ${order.number} bei ${shop.name}`,
    ...render(
      `Bestellung ${order.number}`,
      paragraphs,
      orderLines(ctx),
      { label: "Bestellung ansehen", url: statusUrl },
      // Vertragsbestätigung auf dauerhaftem Datenträger (§ 312f Abs. 2 BGB)
      [
        { title: "Allgemeine Geschäftsbedingungen", text: legal.terms },
        { title: "Widerrufsbelehrung", text: legal.withdrawal },
      ]
        .filter((a) => a.text.trim() !== "")
        .map((a) => ({
          ...a,
          // Eigene Hauptüberschrift entfällt (steht schon als Titel), „## “ wird zur Zeile
          text: a.text
            .trim()
            .replace(/^# .*\n+/, "")
            .replace(/^#{1,2} /gm, ""),
        })),
    ),
  });
}

async function notification(ctx: Context) {
  const { order, company, ownerEmail } = ctx;
  const to = company?.email ?? ownerEmail;
  if (!to) return;
  const a = order.shippingAddress;
  await sendMail({
    to,
    replyTo: order.email,
    subject: `${order.test ? "[Test] " : ""}${
      (order.subscriptionCycle ?? 0) > 1 ? "Abo-Verlängerung" : "Neue Bestellung"
    } ${order.number} – ${formatPrice(order.total)}`,
    ...render(
      `Neue Bestellung ${order.number}`,
      [
        `${a.name}, ${a.postalCode} ${a.city} (${a.country}) · ${order.email}`,
        order.note ? `Anmerkung: ${order.note}` : "",
      ].filter(Boolean),
      orderLines(ctx),
      { label: "Im Admin öffnen", url: `${env.APP_URL}/bestellungen/${order.id}` },
    ),
  });
}

function statusLink({ order, shop }: Context) {
  return {
    label: "Bestellung ansehen",
    url: `${shopUrl(shop.slug)}/bestellung/${order.statusToken}`,
  };
}

function testPrefix({ order }: Context) {
  return order.test ? "[Test] " : "";
}

export type MailAttachment = NonNullable<Parameters<typeof sendMail>[0]["attachments"]>[number];

/** Lieferschein als Anhang, wenn der Shop das will (Einstellungen → Versand) */
async function deliveryNoteAttachment(
  ctx: Context,
  shipmentId?: string,
): Promise<MailAttachment | null> {
  if (!ctx.shop.deliveryNoteInMail || !ctx.order.ships) return null;
  try {
    const result = await packingPdf(
      ctx.order.tenantId,
      ctx.shop.name,
      [ctx.order.id],
      "lieferscheine",
      { shipmentId },
    );
    if (!result) return null;
    return {
      filename: `Lieferschein-${ctx.order.number}.pdf`,
      content: result.pdf,
      contentType: "application/pdf",
    };
  } catch (error) {
    // Ohne Lieferschein geht die Mail trotzdem raus
    console.error(`[jobs] Lieferschein zu ${ctx.order.id}:`, error);
    return null;
  }
}

function carrierName(carrier: string | null) {
  return carrier ? (CARRIERS[carrier as keyof typeof CARRIERS] ?? carrier) : null;
}

/** Sendungen ohne Preise: „2 × Titel (Variante)“ */
function shipmentLines(items: Context["shipments"][number]["items"]): [string, string][] {
  return items.map((i) => [`${i.title}${i.label ? ` (${i.label})` : ""}`, `${i.quantity} ×`]);
}

/**
 * Teilsendung (Versand ausbauen): was in diesem Paket ist, die Sendungsnummer und was noch folgt.
 * Die Rechnung kommt mit der letzten Sendung.
 */
async function partiallyShipped(ctx: Context, shipmentId: string) {
  const { order, shop, company } = ctx;
  const shipment = ctx.shipments.find((s) => s.id === shipmentId);
  if (!shipment) return;
  const shipped = new Map<string, number>();
  for (const s of ctx.shipments)
    if (s.number <= shipment.number)
      for (const i of s.items)
        shipped.set(i.orderItemId, (shipped.get(i.orderItemId) ?? 0) + i.quantity);
  // Was nach dieser Sendung noch fehlt (spätere Sendungen zählen hier nicht)
  const remaining = ctx.shippable
    .map((item) => ({ item, rest: item.quantity - (shipped.get(item.orderItemId) ?? 0) }))
    .filter(({ rest }) => rest > 0);
  const carrier = carrierName(shipment.carrier);
  const paragraphs = [
    `Aus deiner Bestellung ${order.number} haben wir ${shipment.number === 1 ? "ein erstes Paket" : `das ${shipment.number}. Paket`} verschickt${carrier && shipment.carrier !== "other" ? ` mit ${carrier}` : ""}.`,
  ];
  if (shipment.trackingNumber) paragraphs.push(`Sendungsnummer: ${shipment.trackingNumber}`);
  if (remaining.length > 0)
    paragraphs.push(
      `Folgt noch in einer weiteren Sendung: ${remaining
        .map(({ item, rest }) => `${rest} × ${item.title}${item.label ? ` (${item.label})` : ""}`)
        .join(", ")}.`,
    );
  paragraphs.push("Die Rechnung schicken wir dir mit der letzten Sendung.");
  const note = await deliveryNoteAttachment(ctx, shipment.id);
  if (note) paragraphs.push("Den Lieferschein findest du im Anhang.");
  const tracking = trackingUrl(shipment.carrier, shipment.trackingNumber);
  await sendMail({
    to: order.email,
    fromName: shop.name,
    replyTo: company?.email ?? undefined,
    subject: `${testPrefix(ctx)}Ein Teil deiner Bestellung ${order.number} ist unterwegs`,
    attachments: note ? [note] : undefined,
    ...render(
      `Teillieferung ${shipment.number} zu Bestellung ${order.number}`,
      paragraphs,
      shipmentLines(shipment.items),
      tracking ? { label: "Sendung verfolgen", url: tracking } : statusLink(ctx),
    ),
  });
}

/** Versandmail, mit Rechnung als Anhang, sobald es eine gibt (Job „invoice“) */
export async function sendShippedMail(ctx: Context, invoice?: MailAttachment) {
  const { order, shop, company } = ctx;
  // Ohne Paket (S8, z. B. Mitgliedschaft): mit der Zahlung erledigt
  if (!order.ships) {
    await sendMail({
      to: order.email,
      fromName: shop.name,
      replyTo: company?.email ?? undefined,
      subject: `${testPrefix(ctx)}Deine Bestellung ${order.number} ist erledigt`,
      attachments: invoice ? [invoice] : undefined,
      ...render(
        `Bestellung ${order.number} erledigt`,
        [
          `Danke für deine Zahlung – deine Bestellung ${order.number} ist erledigt. Verschickt wird dafür nichts.`,
          ...(order.digitalConsentAt
            ? ["Deine Downloads findest du über „Bestellung ansehen“."]
            : []),
          ...(invoice ? ["Deine Rechnung findest du im Anhang."] : []),
        ],
        orderLines(ctx),
        statusLink(ctx),
      ),
    });
    return;
  }
  const carrier = carrierName(order.carrier);
  const tracking = trackingUrl(order.carrier, order.trackingNumber);
  // Nach Teillieferungen (Versand ausbauen) ist das die letzte Sendung
  const final = ctx.shipments.find((s) => s.final);
  const paragraphs = final
    ? [
        `Die letzte Sendung zu deiner Bestellung ${order.number} ist unterwegs${carrier && order.carrier !== "other" ? ` mit ${carrier}` : ""} – damit ist alles bei dir. Im Paket: ${final.items
          .map((i) => `${i.quantity} × ${i.title}${i.label ? ` (${i.label})` : ""}`)
          .join(", ")}.`,
      ]
    : [
        `Gute Nachricht: Deine Bestellung ${order.number} ist unterwegs${carrier && order.carrier !== "other" ? ` mit ${carrier}` : ""}.`,
      ];
  if (order.trackingNumber) paragraphs.push(`Sendungsnummer: ${order.trackingNumber}`);
  const note = await deliveryNoteAttachment(ctx, final?.id);
  if (invoice && note) paragraphs.push("Rechnung und Lieferschein findest du im Anhang.");
  else if (invoice) paragraphs.push("Deine Rechnung findest du im Anhang.");
  else if (note) paragraphs.push("Den Lieferschein findest du im Anhang.");
  const attachments = [invoice, note].filter((a): a is MailAttachment => !!a);
  // Kauf auf Rechnung (O2): Zahlungsziel nennen
  if (order.paymentProvider === "invoice" && !order.paidAt && order.paymentDueAt)
    paragraphs.push(
      `Bitte überweise ${formatPrice(order.total)} bis zum ${germanDay(order.paymentDueAt)} – die Bankverbindung steht auf der Rechnung.`,
    );
  await sendMail({
    to: order.email,
    fromName: shop.name,
    replyTo: company?.email ?? undefined,
    subject: `${testPrefix(ctx)}Deine Bestellung ${order.number} ist unterwegs`,
    attachments: attachments.length > 0 ? attachments : undefined,
    ...render(
      `Bestellung ${order.number} versendet`,
      paragraphs,
      orderLines(ctx),
      tracking ? { label: "Sendung verfolgen", url: tracking } : statusLink(ctx),
    ),
  });
}

async function cancelled(ctx: Context) {
  const { order, shop, company } = ctx;
  const paragraphs = [`Deine Bestellung ${order.number} bei ${shop.name} wurde storniert.`];
  if (order.refundRef) {
    paragraphs.push(
      `Den Betrag von ${formatPrice(order.total)} erstatten wir über deine Zahlart; das dauert meist ein paar Tage.`,
    );
  } else if (order.paidAt) {
    paragraphs.push(`Bereits gezahlte ${formatPrice(order.total)} überweisen wir dir zurück.`);
  }
  if (company?.email) paragraphs.push(`Fragen? Antworte einfach auf diese Mail.`);
  await sendMail({
    to: order.email,
    fromName: shop.name,
    replyTo: company?.email ?? undefined,
    subject: `${testPrefix(ctx)}Bestellung ${order.number} storniert`,
    ...render(`Bestellung ${order.number} storniert`, paragraphs, orderLines(ctx)),
  });
}

/**
 * Rücksendung erstattet (C8): zurückgekommene Positionen, Betrag, wie er zurückkommt, und die
 * Gutschrift im Anhang.
 */
async function refunded(ctx: Context, tenantId: string, returnId: string) {
  const { order, shop, company } = ctx;
  const found = await withTenant(db, tenantId, async (tx) => {
    const r = (await listReturns(tx, order.id)).find((x) => x.id === returnId) ?? null;
    return { r, note: r?.creditNoteId ? await getCreditNote(tx, r.creditNoteId) : null };
  });
  const { r, note } = found;
  if (!r || r.refundStatus === "open" || r.refundStatus === "none") return;
  const amount = r.itemsAmount + r.shippingAmount;
  const paidAt = r.refundedAt?.toLocaleDateString("sv-SE", { timeZone: "Europe/Berlin" }) ?? null;
  const paragraphs = [
    `Hallo ${order.billingAddress.name},`,
    `deine Rücksendung zu Bestellung ${order.number} ist bei uns angekommen. Wir erstatten dir ${formatPrice(amount)}.`,
    refundSentence(
      r.refundStatus,
      order.paymentProvider,
      r.refundStatus === "refunded" ? paidAt : null,
    ) +
      (r.refundStatus === "refunded"
        ? " Bis er auf deinem Konto ist, dauert es meist ein paar Tage."
        : ""),
  ];
  if (note) paragraphs.push(`Die Gutschrift ${note.displayNumber} findest du im Anhang.`);
  if (company?.email) paragraphs.push("Fragen? Antworte einfach auf diese Mail.");
  await sendMail({
    to: order.email,
    fromName: shop.name,
    replyTo: company?.email ?? undefined,
    subject: `${testPrefix(ctx)}Erstattung zu Bestellung ${order.number}`,
    ...(note
      ? {
          attachments: [
            {
              filename: `Gutschrift-${note.displayNumber}.pdf`,
              content: await invoicePdf(note),
              contentType: "application/pdf",
            },
          ],
        }
      : {}),
    ...render(
      `Erstattung zu Bestellung ${order.number}`,
      paragraphs,
      [
        ...r.items.map(
          (i) =>
            [
              `${i.quantity}× ${i.title}${i.label ? ` (${i.label})` : ""}`,
              formatPrice(i.amount),
            ] as [string, string],
        ),
        ...(r.shippingAmount > 0
          ? [["Versand", formatPrice(r.shippingAmount)] as [string, string]]
          : []),
        ["Erstattung", formatPrice(amount)],
      ],
      statusLink(ctx),
    ),
  });
}

/** Vorkasse-Abo: Geld ist da, der Vertrag läuft ab jetzt */
async function subscriptionStarted(ctx: Context) {
  const { order, shop, company } = ctx;
  await sendMail({
    to: order.email,
    fromName: shop.name,
    replyTo: company?.email ?? undefined,
    subject: `${testPrefix(ctx)}Dein Abo bei ${shop.name} läuft`,
    ...render(
      "Dein Abo läuft",
      [
        `Deine Zahlung für Bestellung ${order.number} ist da – wir versenden die erste Lieferung. Zu jeder weiteren Lieferung bekommst du eine Rechnung.`,
        ...subscriptionParagraphs(ctx),
      ],
      orderLines(ctx),
      statusLink(ctx),
    ),
  });
}

const germanDay = (d: Date) =>
  d.toLocaleDateString("de-DE", { timeZone: "Europe/Berlin", dateStyle: "long" });

/**
 * Zahlungserinnerung bei Vorkasse (Phase O). Ist die Zahlung inzwischen da oder die Bestellung
 * storniert, geht nichts raus. Die letzte Erinnerung nennt den Storno-Termin, falls eingestellt.
 */
async function paymentReminder(ctx: Context, tenantId: string, last: boolean) {
  const { order, shop, company } = ctx;
  if (order.status !== "new") return;
  const settings = await withTenant(db, tenantId, (tx) => getReminderSettings(tx));
  const deadline =
    last && order.paymentRemindedAt ? cancelDeadline(settings, order.paymentRemindedAt) : null;
  const paragraphs = [
    `für deine Bestellung ${order.number} vom ${germanDay(order.createdAt)} bei ${shop.name} ist noch keine Zahlung bei uns eingegangen.`,
    bankDetails(ctx) ??
      `Bitte überweise ${formatPrice(order.total)} mit dem Verwendungszweck „Bestellung ${order.number}“.`,
    deadline
      ? `Geht die Zahlung bis zum ${germanDay(deadline)} nicht ein, stornieren wir die Bestellung und geben die Ware wieder frei.`
      : "Sobald die Zahlung da ist, versenden wir.",
    "Hast du schon überwiesen? Dann ist alles gut – die Zahlung ist wahrscheinlich noch unterwegs.",
    "Möchtest du die Bestellung nicht mehr? Antworte einfach auf diese Mail.",
  ];
  if (!company?.email) paragraphs.pop();
  await sendMail({
    to: order.email,
    fromName: shop.name,
    replyTo: company?.email ?? undefined,
    subject: `${testPrefix(ctx)}${last ? "Letzte Erinnerung" : "Zahlungserinnerung"}: Bestellung ${order.number}`,
    ...render(
      last ? "Letzte Zahlungserinnerung" : "Zahlungserinnerung",
      [`Hallo ${order.billingAddress.name},`, ...paragraphs],
      orderLines(ctx),
      statusLink(ctx),
    ),
  });
}

/** Nach der letzten Erinnerung automatisch storniert (Phase O): Kunde und Händler erfahren es */
async function paymentCancelled(ctx: Context) {
  const { order, shop, company, ownerEmail } = ctx;
  await sendMail({
    to: order.email,
    fromName: shop.name,
    replyTo: company?.email ?? undefined,
    subject: `${testPrefix(ctx)}Bestellung ${order.number} storniert`,
    ...render(
      `Bestellung ${order.number} storniert`,
      [
        `Für deine Bestellung ${order.number} bei ${shop.name} ist trotz Erinnerung keine Zahlung eingegangen. Deshalb haben wir sie storniert.`,
        "Falls du doch schon überwiesen hast, melde dich bitte – wir klären das und überweisen dir den Betrag zurück oder versenden doch noch.",
      ],
      orderLines(ctx),
    ),
  });
  const to = company?.email ?? ownerEmail;
  if (!to) return;
  await sendMail({
    to,
    replyTo: order.email,
    subject: `${testPrefix(ctx)}Bestellung ${order.number} automatisch storniert – keine Zahlung`,
    ...render(
      `Bestellung ${order.number} automatisch storniert`,
      [
        `Für die Vorkasse-Bestellung ${order.number} (${order.email}) ist trotz Zahlungserinnerung kein Geld eingegangen. Sie ist storniert, der Bestand ist zurückgebucht.`,
      ],
      orderLines(ctx),
      { label: "Im Admin öffnen", url: `${env.APP_URL}/bestellungen/${order.id}` },
    ),
  });
}

/**
 * Mahnung bei Kauf auf Rechnung (O2) mit dem Mahn-PDF im Anhang. Ist inzwischen bezahlt, geht
 * nichts raus. Mit der letzten Stufe bekommt auch der Händler Bescheid.
 */
async function dunningNotice(ctx: Context, tenantId: string, noticeId: string) {
  const { order, shop, company, ownerEmail } = ctx;
  if (order.paidAt || order.status === "cancelled") return;
  const doc = await dunningPdf(tenantId, noticeId, shop.name);
  if (!doc) return;
  const { letter, levels } = doc;
  const label = letter.notice.label;
  const ref = letter.invoice ? `Rechnung ${letter.invoice.number}` : `Bestellung ${order.number}`;
  await sendMail({
    to: order.email,
    fromName: shop.name,
    replyTo: company?.email ?? undefined,
    subject: `${testPrefix(ctx)}${label}: ${ref}`,
    attachments: [{ filename: doc.fileName, content: doc.pdf, contentType: "application/pdf" }],
    ...render(
      label,
      [
        `Hallo ${order.billingAddress.name},`,
        ...dunningParagraphs(letter, levels),
        `Offen sind ${formatPrice(letter.notice.amount)}${letter.notice.fees > 0 ? ` einschließlich ${formatPrice(letter.notice.fees)} Mahngebühren` : ""}. Das Schreiben mit der Bankverbindung findest du im Anhang.`,
      ],
      orderLines(ctx),
      statusLink(ctx),
    ),
  });
  if (letter.notice.level < levels) return;
  const to = company?.email ?? ownerEmail;
  if (!to) return;
  await sendMail({
    to,
    replyTo: order.email,
    subject: `${testPrefix(ctx)}Letzte Mahnung zu Bestellung ${order.number} verschickt`,
    ...render(
      `Letzte Mahnung zu Bestellung ${order.number}`,
      [
        `Für die Bestellung ${order.number} (${order.email}) auf Rechnung ist trotz Mahnung kein Geld eingegangen. Die letzte Mahnung ist raus, Frist bis ${letter.notice.deadline.split("-").reverse().join(".")}. Danach geht nichts mehr automatisch – ob du ein Mahnverfahren einleitest, entscheidest du.`,
      ],
      orderLines(ctx),
      { label: "Im Admin öffnen", url: `${env.APP_URL}/bestellungen/${order.id}` },
    ),
  });
}

const TEMPLATES: Record<string, (ctx: Context, tenantId: string) => Promise<void>> = {
  subscription_started: subscriptionStarted,
  order_confirmation: confirmation,
  order_notification: notification,
  order_shipped: (ctx) => sendShippedMail(ctx),
  order_cancelled: cancelled,
};

export async function sendOrderMail(job: ClaimedJob): Promise<void> {
  if ("withdrawalId" in job.payload) return sendWithdrawalMail(job);
  if ("cancellationId" in job.payload) return sendCancellationMail(job);
  if (isAccountMail(job.payload)) return sendAccountMail(job);
  if (isSubscriptionMail(job.payload)) return sendSubscriptionMail(job);
  if (String(job.payload.template ?? "").startsWith("review_")) return sendReviewMail(job);
  if (String(job.payload.template ?? "").startsWith("question_")) return sendQuestionMail(job);
  if (String(job.payload.template ?? "").startsWith("restock_")) return sendRestockMail(job);
  if (job.payload.template === CONTACT_MAIL) return sendContactMail(job);
  if (isRecallMail(job.payload)) return sendRecallMail(job);
  if (job.payload.template === NEWSLETTER_MAIL_JOB_TEMPLATE) return sendNewsletterMail(job);
  const { template, orderId, last, noticeId, returnId, shipmentId } = job.payload as {
    template: string;
    orderId: string;
    last?: boolean;
    noticeId?: string;
    returnId?: string;
    shipmentId?: string;
  };
  const ctx = await withTenant(db, job.tenantId, (tx) => getOrderMailContext(tx, orderId));
  if (ctx) {
    if (template === PAYMENT_REMINDER_MAIL) await paymentReminder(ctx, job.tenantId, last === true);
    else if (template === PAYMENT_CANCELLED_MAIL) await paymentCancelled(ctx);
    else if (template === DUNNING_MAIL && noticeId)
      await dunningNotice(ctx, job.tenantId, noticeId);
    else if (template === REFUND_MAIL && returnId) await refunded(ctx, job.tenantId, returnId);
    else if (template === PARTIAL_SHIPPED_MAIL && shipmentId)
      await partiallyShipped(ctx, shipmentId);
    else {
      const send = TEMPLATES[template];
      if (!send) throw new Error(`Unbekannte Mail-Vorlage ${template}`);
      await send(ctx, job.tenantId);
    }
  }
  await withTenant(db, job.tenantId, (tx) =>
    finishJob(tx, job.id, {
      status: "done",
      result: ctx ? { template } : { skipped: "Bestellung gelöscht" },
    }),
  );
}
